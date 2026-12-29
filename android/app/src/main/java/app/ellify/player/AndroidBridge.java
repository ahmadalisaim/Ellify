package app.ellify.player;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.webkit.JavascriptInterface;
import org.json.*;
import java.util.concurrent.*;
import java.util.*;

final class AndroidBridge {
 private final MainActivity activity;
 private final MusicLibrary library;
 private final ExecutorService worker=Executors.newSingleThreadExecutor();
 AndroidBridge(MainActivity a){activity=a;library=new MusicLibrary(a);}
 @JavascriptInterface public boolean ready(){return true;}
 @JavascriptInterface public void request(String key,String command,String raw){
  if(key==null||!key.matches("[a-zA-Z0-9_-]{1,80}")||command==null||raw==null||raw.length()>1024*1024)return;
  try{JSONObject args=new JSONObject(raw);switch(command){
   case "import_music":activity.runOnUiThread(()->activity.pickNative(key));break;
   case "playback":case "queue":case "forget_track":case "studio_status":case "studio_set":case "open_web_sources":case "open_provider": activity.runOnUiThread(()->handleMain(key,command,args));break;
   case "library":case "legacy_begin":case "legacy_chunk":case "legacy_finish":case "legacy_cancel":worker.execute(()->handleStorage(key,command,args));break;
   default:reply(key,null,"Operation not supported");
  }}catch(Exception e){reply(key,null,"Invalid request");}
 }
 private void handleMain(String key,String c,JSONObject a){try{
      if(c.equals("open_provider")){String url=ProviderPolicy.allowed(a.optString("url"));if(url==null){reply(key,null,"Unsupported catalog address");return;}Intent browser=new Intent(Intent.ACTION_VIEW,Uri.parse(url));browser.addCategory(Intent.CATEGORY_BROWSABLE);activity.startActivity(browser);reply(key,true,null);return;}
  if(c.equals("open_web_sources")){Intent browser=new Intent(Intent.ACTION_VIEW,Uri.parse("https://ahmadalisaim.github.io/Ellify/#sources"));browser.addCategory(Intent.CATEGORY_BROWSABLE);activity.startActivity(browser);reply(key,true,null);return;}
  if(c.equals("studio_status")||c.equals("studio_set")){PlaybackService s=PlaybackService.current();if(s==null){reply(key,new JSONObject().put("available",false),null);return;}if(c.equals("studio_set"))s.studioSet(a.getJSONObject("settings"));reply(key,s.studioStatus(),null);return;}
  if(c.equals("queue")){JSONArray ids=a.optJSONArray("ids");if(ids==null)throw new IllegalArgumentException();PlaybackService.sync(ids,a.optInt("repeat"),a.optBoolean("shuffle"));reply(key,true,null);return;}
  if(c.equals("forget_track")){String id=a.getString("id");PlaybackService s=PlaybackService.current();if(s!=null&&id.equals(s.status().optString("id")))s.stopPlayback();worker.execute(()->{try{library.forget(id);reply(key,true,null);}catch(Exception e){reply(key,null,"Cannot remove track");}});return;}
  String action=a.getString("action");PlaybackService s=PlaybackService.current();String id=a.optString("id");
  switch(action){
   case "play":library.track(id);if(s==null){Intent i=new Intent(activity,PlaybackService.class).setAction("play").putExtra("id",id);if(Build.VERSION.SDK_INT>=26)activity.startForegroundService(i);else activity.startService(i);reply(key,new JSONObject().put("id",id).put("duration",library.track(id).optDouble("duration")).put("position",0).put("playing",true).put("ended",false),null);return;}s.play(id);break;
   case "pause":if(s!=null)s.pause(false);break;
   case "resume":if(s!=null)s.resume();break;
   case "seek":if(s!=null)s.seek(a.optDouble("value",0));break;
   case "volume":PlaybackService.setVolume(a.optDouble("value",.8));break;
   case "sleep":PlaybackService.sleep(a.optDouble("value",0));break;
   case "stop":if(s!=null)s.stopPlayback();break;
   case "status":break;
   default:throw new IllegalArgumentException();
  }
  reply(key,s==null?new JSONObject().put("id",JSONObject.NULL).put("duration",0).put("position",0).put("playing",false).put("ended",false):s.status(),null);
 }catch(Exception e){reply(key,null,"Playback request failed");}}
 private void handleStorage(String key,String c,JSONObject a){try{Object result;
  switch(c){
  case "library":result=library.list();break;
  case "legacy_begin":result=library.beginLegacy(a.getString("id"),a.getLong("size"));break;
  case "legacy_chunk":library.chunk(a.getString("id"),a.getString("data"));result=true;break;
  case "legacy_finish":result=library.finishLegacy(a.getJSONObject("track"),a.getLong("size"));break;
  case "legacy_cancel":library.cancel(a.getString("id"));result=true;break;
  default:throw new IllegalArgumentException();
  }reply(key,result,null);}catch(Exception e){reply(key,null,"Local audio operation failed (file format, size or storage)");}}
 void imported(String key,List<Uri> uris){worker.execute(()->{JSONArray rows=new JSONArray();int failed=0;for(Uri u:uris){try{rows.put(library.importUri(activity,u));}catch(Exception e){failed++;}}reply(key,rows,rows.length()==0&&failed>0?"Selected audio could not be imported (format, size or storage)":null);});}
 void reply(String key,Object value,String error){activity.runOnUiThread(()->{try{JSONObject data=new JSONObject().put("value",value==null?JSONObject.NULL:value).put("error",error==null?JSONObject.NULL:error);activity.deliverNative(key,data);}catch(Exception ignored){}});}
 void close(){worker.shutdown();}
}
