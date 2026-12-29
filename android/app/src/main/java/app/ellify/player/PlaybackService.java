package app.ellify.player;

import android.app.*;
import android.content.*;
import android.media.*;
import android.media.session.*;
import android.os.*;
import org.json.*;
import java.util.*;

public final class PlaybackService extends Service {
 private static PlaybackService instance;
 private MusicLibrary library;
 private MediaPlayer player; private final AndroidEffects effects=new AndroidEffects();
 private MediaSession session;
 private AudioManager manager;
 private AudioFocusRequest focus;
 private boolean focusHeld=false, resumeOnGain=false, prepared=false, requested=false, ended=false;
 private String id=null, error="";
 private double volume=.8;
 private final ArrayList<String> queue=new ArrayList<>();
 private int repeat=0;
 private boolean shuffle=false;
 private static final String CHANNEL="ellify-playback";
 private final BroadcastReceiver noisy=new BroadcastReceiver(){@Override public void onReceive(Context c,Intent i){pause(false);}};
 private final AudioManager.OnAudioFocusChangeListener listener=change->{if(change==AudioManager.AUDIOFOCUS_GAIN){if(player!=null)player.setVolume((float)volume,(float)volume);if(resumeOnGain){resumeOnGain=false;resume();}}else if(change==AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK){if(player!=null)player.setVolume((float)(volume*.2),(float)(volume*.2));}else if(change==AudioManager.AUDIOFOCUS_LOSS_TRANSIENT){resumeOnGain=requested;pause(true);}else{resumeOnGain=false;pause(false);}};
 static PlaybackService current(){return instance;}
 private static JSONArray pendingQueue=new JSONArray();private static int pendingRepeat;private static boolean pendingShuffle;private static double pendingVolume=.8; private static long sleepUntil=0;
 private final Handler timerHandler=new Handler(Looper.getMainLooper()); private final Runnable sleepAction=()->{sleepUntil=0;pause(false);};
 static void sleep(double minutes){sleepUntil=Double.isFinite(minutes)&&minutes>0?SystemClock.elapsedRealtime()+(long)(Math.min(1440,minutes)*60000):0;if(instance!=null)instance.scheduleSleep();}
 private void scheduleSleep(){timerHandler.removeCallbacks(sleepAction);if(sleepUntil>0)timerHandler.postDelayed(sleepAction,Math.max(0,sleepUntil-SystemClock.elapsedRealtime()));}
 static void sync(JSONArray ids,int r,boolean s){pendingQueue=ids;pendingRepeat=r;pendingShuffle=s;if(instance!=null)instance.applyQueue();}
 static void setVolume(double v){pendingVolume=Math.max(0,Math.min(1,v));if(instance!=null){instance.volume=pendingVolume;if(instance.player!=null)instance.player.setVolume((float)pendingVolume,(float)pendingVolume);}}
 private void applyQueue(){queue.clear();for(int i=0;i<Math.min(pendingQueue.length(),20000);i++){String v=pendingQueue.optString(i);if(MusicLibrary.validId(v)&&!queue.contains(v))queue.add(v);}repeat=Math.max(0,Math.min(2,pendingRepeat));shuffle=pendingShuffle;}
 @Override public void onCreate(){super.onCreate();instance=this;library=new MusicLibrary(this);manager=(AudioManager)getSystemService(AUDIO_SERVICE);volume=pendingVolume;applyQueue();scheduleSleep();
  if(Build.VERSION.SDK_INT>=26){NotificationChannel c=new NotificationChannel(CHANNEL,"Ellify playback",NotificationManager.IMPORTANCE_LOW);c.setSound(null,null);((NotificationManager)getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(c);}
  IntentFilter f=new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);if(Build.VERSION.SDK_INT>=33)registerReceiver(noisy,f,Context.RECEIVER_NOT_EXPORTED);else registerReceiver(noisy,f);
  session=new MediaSession(this,"Ellify");session.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS|MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);session.setCallback(new MediaSession.Callback(){@Override public void onPlay(){resume();}@Override public void onPause(){pause(false);}@Override public void onStop(){stopPlayback();}@Override public void onSkipToNext(){advance(false,false);}@Override public void onSkipToPrevious(){if(position()>3)seek(0);else advance(true,false);}@Override public void onSeekTo(long ms){seek(ms/1000d);}});session.setActive(true);
 }
 @Override public int onStartCommand(Intent intent,int flags,int startId){if(intent==null){stopSelf();return START_NOT_STICKY;}String a=intent.getAction();if("play".equals(a)){startForeground(7,notification());play(intent.getStringExtra("id"));}else if("pause".equals(a))pause(false);else if("resume".equals(a))resume();else if("next".equals(a))advance(false,false);else if("prev".equals(a)){if(position()>3)seek(0);else advance(true,false);}else if("stop".equals(a))stopPlayback();return START_NOT_STICKY;}
 private boolean requestFocus(){if(focusHeld)return true;int result;if(Build.VERSION.SDK_INT>=26){focus=new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build()).setOnAudioFocusChangeListener(listener,new Handler(Looper.getMainLooper())).build();result=manager.requestAudioFocus(focus);}else result=manager.requestAudioFocus(listener,AudioManager.STREAM_MUSIC,AudioManager.AUDIOFOCUS_GAIN);focusHeld=result==AudioManager.AUDIOFOCUS_REQUEST_GRANTED;return focusHeld;}
 private void abandon(){if(!focusHeld)return;focusHeld=false;if(Build.VERSION.SDK_INT>=26&&focus!=null)manager.abandonAudioFocusRequest(focus);else manager.abandonAudioFocus(listener);}
 void play(String track){try{JSONObject t=library.track(track);releasePlayer();id=track;ended=false;error="";requested=true;prepared=false;resumeOnGain=false;if(!requestFocus())throw new IllegalStateException("Audio focus unavailable");MediaPlayer p=new MediaPlayer();player=p;p.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());p.setWakeMode(this,PowerManager.PARTIAL_WAKE_LOCK);p.setVolume((float)volume,(float)volume);p.setDataSource(library.file(track).getAbsolutePath());p.setOnPreparedListener(x->{if(player!=x)return;prepared=true;if(requested){x.start();} effects.attach(x); publish();});p.setOnCompletionListener(x->{if(player==x){ended=true;advance(false,true);}});p.setOnErrorListener((x,a,b)->{if(player==x){error="Playback failed on this device";requested=false;releasePlayer();abandon();publish();}return true;});
  session.setMetadata(new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE,t.optString("title")).putString(MediaMetadata.METADATA_KEY_ARTIST,t.optString("artist")).putString(MediaMetadata.METADATA_KEY_ALBUM,t.optString("album")).putLong(MediaMetadata.METADATA_KEY_DURATION,(long)(t.optDouble("duration",0)*1000)).build());p.prepareAsync();publish();
 }catch(Exception e){error="Could not play this audio";requested=false;releasePlayer();abandon();publish();}}
 void pause(boolean transientLoss){requested=false;if(!transientLoss){resumeOnGain=false;abandon();}try{if(player!=null&&prepared&&player.isPlaying())player.pause();}catch(Exception ignored){}publish();}
 void resume(){if(id==null)return;if(ended||player==null){play(id);return;}if(!requestFocus()){error="Audio focus unavailable";publish();return;}requested=true;ended=false;try{if(prepared&&!player.isPlaying()){player.start(); effects.apply();}}catch(Exception e){error="Playback failed";}publish();}
 void seek(double sec){if(player==null||!prepared)return;try{int ms=(int)Math.max(0,Math.min(player.getDuration(),sec*1000));if(Build.VERSION.SDK_INT>=26)player.seekTo(ms,MediaPlayer.SEEK_CLOSEST);else player.seekTo(ms);ended=false;}catch(Exception ignored){}publish();}
 private double position(){try{return player!=null&&prepared?player.getCurrentPosition()/1000d:0;}catch(Exception e){return 0;}}
 private double duration(){try{return player!=null&&prepared?player.getDuration()/1000d:id==null?0:library.track(id).optDouble("duration",0);}catch(Exception e){return 0;}}
 private boolean playing(){try{return player!=null&&prepared&&player.isPlaying();}catch(Exception e){return false;}}
 void advance(boolean back,boolean automatic){if(id==null||queue.isEmpty()){pause(false);ended=true;publish();return;}int n=QueuePolicy.next(queue,id,back,automatic,repeat,shuffle,new Random());if(n<0){requested=false;ended=true;abandon();publish();return;}play(queue.get(n));}
 void stopPlayback(){releasePlayer();requested=false;id=null;ended=false;abandon();PlaybackWidget.refresh(this);stopForeground(true);stopSelf();}
  WidgetState widgetSnapshot(){if(id==null)return WidgetState.idle();try{JSONObject t=library.track(id);return new WidgetState(true,playing()||requested&&!prepared,t.optString("title"),t.optString("artist"));}catch(Exception e){return WidgetState.idle();}}
 void widgetToggle(){if(id==null)return;if(requested||playing())pause(false);else resume();}
 void widgetPrevious(){if(id==null)return;if(position()>3)seek(0);else advance(true,false);}
 void widgetNext(){if(id!=null)advance(false,false);}
 JSONObject studioStatus()throws org.json.JSONException{return effects.status();}
 void studioSet(JSONObject prefs){AndroidEffects.remember(prefs);effects.apply();}
 private void releasePlayer(){effects.release();if(player!=null){player.release();player=null;}prepared=false;}
 private PendingIntent action(String a,int n){return PendingIntent.getService(this,n,new Intent(this,PlaybackService.class).setAction(a),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);}
 private Notification notification(){String title="Ellify",artist="Local music";if(id!=null)try{JSONObject t=library.track(id);title=t.optString("title","Ellify");artist=t.optString("artist","Local music");}catch(Exception ignored){}
 Notification.Builder b=Build.VERSION.SDK_INT>=26?new Notification.Builder(this,CHANNEL):new Notification.Builder(this);b.setSmallIcon(android.R.drawable.ic_media_play).setContentTitle(title).setContentText(artist).setVisibility(Notification.VISIBILITY_PRIVATE).setContentIntent(PendingIntent.getActivity(this,9,new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT)).setOngoing(requested)
 .addAction(android.R.drawable.ic_media_previous,"Previous",action("prev",1)).addAction(requested?android.R.drawable.ic_media_pause:android.R.drawable.ic_media_play,requested?"Pause":"Play",action(requested?"pause":"resume",2)).addAction(android.R.drawable.ic_media_next,"Next",action("next",3)).addAction(android.R.drawable.ic_menu_close_clear_cancel,"Stop",action("stop",4)).setDeleteIntent(action("stop",4)).setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0,1,2));return b.build();}
 private void publish(){if(session==null)return;int state=playing()?PlaybackState.STATE_PLAYING:requested&&!prepared?PlaybackState.STATE_BUFFERING:id==null?PlaybackState.STATE_STOPPED:PlaybackState.STATE_PAUSED;session.setPlaybackState(new PlaybackState.Builder().setActions(PlaybackState.ACTION_PLAY|PlaybackState.ACTION_PAUSE|PlaybackState.ACTION_PLAY_PAUSE|PlaybackState.ACTION_SKIP_TO_NEXT|PlaybackState.ACTION_SKIP_TO_PREVIOUS|PlaybackState.ACTION_SEEK_TO|PlaybackState.ACTION_STOP).setState(state,(long)(position()*1000),playing()?1:0).build());((NotificationManager)getSystemService(NOTIFICATION_SERVICE)).notify(7,notification());PlaybackWidget.refresh(this);}
 JSONObject status(){try{return new JSONObject().put("id",id==null?JSONObject.NULL:id).put("position",position()).put("duration",duration()).put("playing",playing()||requested&&!prepared).put("ended",ended).put("error",error).put("sleepRemaining",sleepUntil==0?0:Math.max(0,sleepUntil-SystemClock.elapsedRealtime())/1000);}catch(Exception e){return new JSONObject();}}
 @Override public IBinder onBind(Intent intent){return null;}
 @Override public void onDestroy(){timerHandler.removeCallbacks(sleepAction);releasePlayer();abandon();unregisterReceiver(noisy);session.setActive(false);session.release();instance=null;PlaybackWidget.refresh(this);stopForeground(true);super.onDestroy();}
}
