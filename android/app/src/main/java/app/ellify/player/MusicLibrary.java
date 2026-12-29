package app.ellify.player;
import android.content.Context;
import android.net.Uri;
import android.database.Cursor;
import android.provider.OpenableColumns;
import android.media.MediaMetadataRetriever;
import android.os.StatFs;
import android.util.Base64;
import org.json.*;
import java.io.*;
import java.util.*;

final class MusicLibrary {
 static final long TRACK_LIMIT=512L*1024*1024;
 private final File root;
 MusicLibrary(Context c){root=new File(c.getFilesDir(),"audio-v1");if(!root.isDirectory()&&!root.mkdirs())throw new IllegalStateException("Music storage unavailable");}
 static boolean validId(String id){return id!=null&&id.matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");}
 File file(String id){if(!validId(id))throw new IllegalArgumentException("Invalid track ID");return new File(root,id+".audio");}
 private File meta(String id){if(!validId(id))throw new IllegalArgumentException("Invalid track ID");return new File(root,id+".json");}
 private File stage(String id){if(!validId(id))throw new IllegalArgumentException("Invalid track ID");return new File(root,id+".part");}
 synchronized JSONArray list(){JSONArray a=new JSONArray(); File[] fs=root.listFiles((d,n)->n.endsWith(".json"));if(fs==null)return a;for(File f:fs){try{JSONObject j=read(f);if(file(j.getString("id")).isFile())a.put(j);}catch(Exception ignored){}}return a;}
 synchronized JSONObject track(String id)throws Exception{if(!file(id).isFile())throw new IOException("Track not found");return read(meta(id));}
 private JSONObject read(File f)throws Exception{if(f.length()>65536)throw new IOException("Invalid metadata");try(InputStream in=new FileInputStream(f)){ByteArrayOutputStream o=new ByteArrayOutputStream();byte[] b=new byte[4096];int n;while((n=in.read(b))!=-1)o.write(b,0,n);return new JSONObject(o.toString("UTF-8"));}}
 private void commit(String id,JSONObject metadata)throws Exception{File tmp=new File(root,id+".meta-part");try(FileOutputStream o=new FileOutputStream(tmp)){o.write(metadata.toString().getBytes("UTF-8"));o.getFD().sync();}if(!tmp.renameTo(meta(id)))throw new IOException("Cannot save track metadata");}
 private void space(long size)throws IOException{if(size<1||size>TRACK_LIMIT)throw new IOException("Audio must be between 1 byte and 512 MiB");if(new StatFs(root.getAbsolutePath()).getAvailableBytes()<size+32L*1024*1024)throw new IOException("Not enough device storage");}
 JSONObject importUri(Context c,Uri uri)throws Exception{
  String name="Audio"; long size=-1;
  try(Cursor cur=c.getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE},null,null,null)){if(cur!=null&&cur.moveToFirst()){if(!cur.isNull(0))name=cur.getString(0);if(!cur.isNull(1))size=cur.getLong(1);}}
  if(size>0)space(size);
  String id=UUID.randomUUID().toString(); String label=name.replaceFirst("\\.[^.]+$","");
  String format=name.contains(".")?name.substring(name.lastIndexOf('.')+1).toLowerCase(Locale.ROOT):"audio";
  JSONObject t=new JSONObject().put("id",id).put("key",id).put("title",trim(label)).put("artist","").put("album","").put("format",trim(format)).put("duration",0);
  File part=stage(id);
  try(InputStream in=c.getContentResolver().openInputStream(uri);FileOutputStream o=new FileOutputStream(part)){if(in==null)throw new IOException("Cannot open selected audio");byte[] b=new byte[65536];long total=0;int n;while((n=in.read(b))!=-1){total+=n;if(total>TRACK_LIMIT)throw new IOException("Audio exceeds 512 MiB");o.write(b,0,n);}if(total==0)throw new IOException("Empty audio");o.getFD().sync();}
  catch(Exception e){part.delete();throw e;}
  try{return finish(id,t);}catch(Exception e){part.delete();file(id).delete();throw e;}
 }
 private JSONObject finish(String id,JSONObject t)throws Exception{
  File part=stage(id);if(!part.isFile())throw new IOException("Incomplete audio");
  MediaMetadataRetriever m=new MediaMetadataRetriever(); try{m.setDataSource(part.getAbsolutePath());
   String dur=m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);if(dur==null)throw new IOException("Unsupported or damaged audio");
   t.put("duration",Long.parseLong(dur)/1000d);
   for(String k:new String[]{"title","artist","album"}){int key=k.equals("title")?MediaMetadataRetriever.METADATA_KEY_TITLE:k.equals("artist")?MediaMetadataRetriever.METADATA_KEY_ARTIST:MediaMetadataRetriever.METADATA_KEY_ALBUM;String value=m.extractMetadata(key);if(value!=null&&!value.trim().isEmpty())t.put(k,trim(value));}
  }finally{m.release();}
  if(!part.renameTo(file(id)))throw new IOException("Cannot save audio");try{commit(id,t);}catch(Exception e){file(id).delete();throw e;}return t;
 }
 synchronized boolean beginLegacy(String id,long size)throws Exception{if(file(id).isFile()&&meta(id).isFile())return false;space(size);File p=stage(id);if(p.exists())p.delete();try(FileOutputStream out=new FileOutputStream(p)){out.getFD().sync();}return true;}
 synchronized void chunk(String id,String data)throws Exception{if(data.length()>262144)throw new IOException("Transfer chunk too big");File p=stage(id);if(!p.isFile())throw new IOException("No migration in progress");byte[] bytes=Base64.decode(data,Base64.DEFAULT);if(p.length()+bytes.length>TRACK_LIMIT)throw new IOException("Audio too large");try(FileOutputStream out=new FileOutputStream(p,true)){out.write(bytes);}}
 synchronized JSONObject finishLegacy(JSONObject t,long expected)throws Exception{String id=t.getString("id");if(file(id).isFile()&&meta(id).isFile())return track(id);if(stage(id).length()!=expected||expected<=0)throw new IOException("Incomplete audio migration");JSONObject cleaned=new JSONObject().put("id",id);for(String k:new String[]{"key","title","artist","album","format"})cleaned.put(k,trim(t.optString(k)));return finish(id,cleaned);}
 synchronized void cancel(String id){if(validId(id))stage(id).delete();}
 synchronized void forget(String id){file(id).delete();meta(id).delete();stage(id).delete();}
 static String trim(String s){return s==null?"":s.substring(0,Math.min(4096,s.length()));}
}
