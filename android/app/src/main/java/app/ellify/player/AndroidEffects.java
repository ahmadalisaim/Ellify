package app.ellify.player;
import android.media.MediaPlayer;
import android.media.audiofx.*;
import org.json.*;

final class AndroidEffects {
 private Equalizer eq; private BassBoost bass; private LoudnessEnhancer loud;
 private MediaPlayer player;
 private static JSONObject prefs=new JSONObject();
 private boolean rateAvailable;
 static void remember(JSONObject p){prefs=p;}
 void attach(MediaPlayer p){release();player=p;int session=p.getAudioSessionId();try{eq=new Equalizer(0,session);}catch(Exception ignored){}try{bass=new BassBoost(0,session);}catch(Exception ignored){}try{loud=new LoudnessEnhancer(session);}catch(Exception ignored){}try{p.getPlaybackParams();rateAvailable=true;}catch(Exception ignored){}apply();}
 JSONObject status()throws JSONException{
  JSONArray bands=new JSONArray();JSONObject result=new JSONObject().put("available",player!=null).put("direct",prefs.optBoolean("direct",true));
  if(eq!=null&&eq.hasControl())try{short[] limits=eq.getBandLevelRange();for(short i=0;i<eq.getNumberOfBands();i++)bands.put(new JSONObject().put("hz",eq.getCenterFreq(i)/1000d).put("min",limits[0]/100d).put("max",limits[1]/100d).put("gain",prefs.optJSONArray("eq")==null?0:prefs.optJSONArray("eq").optDouble(i,0)));}catch(Exception ignored){}
  return result.put("bands",bands).put("bassSupported",bass!=null&&bass.hasControl()&&bass.getStrengthSupported()).put("loudnessSupported",loud!=null&&loud.hasControl()).put("rateSupported",rateAvailable).put("bass",prefs.optDouble("bass",0)).put("loudness",prefs.optDouble("loudness",0)).put("rate",prefs.optDouble("rate",1));
 }
 private static double clamp(double d,double min,double max,double fallback){return Double.isFinite(d)?Math.max(min,Math.min(max,d)):fallback;}
 void apply(){if(player==null)return;boolean direct=prefs.optBoolean("direct",true);
  if(eq!=null)try{JSONArray a=prefs.optJSONArray("eq");short[] lim=eq.getBandLevelRange();for(short i=0;i<eq.getNumberOfBands();i++){double val=a==null?0:clamp(a.optDouble(i,0),lim[0]/100d,lim[1]/100d,0);eq.setBandLevel(i,(short)Math.round(val*100));}eq.setEnabled(!direct);}catch(Exception e){try{eq.release();}catch(Exception ignored){}eq=null;}
  if(bass!=null)try{if(bass.getStrengthSupported())bass.setStrength((short)(clamp(prefs.optDouble("bass",0),0,1,0)*1000));bass.setEnabled(!direct&&bass.getStrengthSupported()&&prefs.optDouble("bass",0)>0);}catch(Exception e){try{bass.release();}catch(Exception ignored){}bass=null;}
  if(loud!=null)try{loud.setTargetGain((int)(clamp(prefs.optDouble("loudness",0),0,12,0)*100));loud.setEnabled(!direct&&prefs.optDouble("loudness",0)>0);}catch(Exception e){try{loud.release();}catch(Exception ignored){}loud=null;}
  if(rateAvailable)try{boolean wasPlaying=player.isPlaying();if(wasPlaying)player.setPlaybackParams(player.getPlaybackParams().setSpeed((float)(direct?1:clamp(prefs.optDouble("rate",1),.5,2,1))).setPitch(1));}catch(Exception e){rateAvailable=false;}
 }
 void release(){if(eq!=null)try{eq.release();}catch(Exception ignored){}if(bass!=null)try{bass.release();}catch(Exception ignored){}if(loud!=null)try{loud.release();}catch(Exception ignored){}eq=null;bass=null;loud=null;player=null;rateAvailable=false;}
}
