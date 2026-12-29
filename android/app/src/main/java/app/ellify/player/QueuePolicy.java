package app.ellify.player;
import java.util.List;
import java.util.Random;
final class QueuePolicy {
 static int next(List<String> ids,String id,boolean back,boolean automatic,int repeat,boolean shuffle,Random rng){
  if(ids.isEmpty())return -1;int i=ids.indexOf(id);
  if(automatic&&repeat==2)return i<0?0:i;
  if(shuffle&&ids.size()>1&&i>=0)return(i+1+rng.nextInt(ids.size()-1))%ids.size();
  int n=i<0?(back?ids.size()-1:0):i+(back?-1:1);
  if(n<0||n>=ids.size()){if(automatic&&repeat==0)return -1;n=(n+ids.size())%ids.size();}
  return n;
 }
}