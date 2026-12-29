package app.ellify.player;
import java.net.URI;
import java.net.URLDecoder;
import java.util.Locale;
import java.util.HashSet;
final class ProviderPolicy {
 static String allowed(String value){
  if(value==null||value.length()>2048)return null;
  try{
   URI u=new URI(value);
   String h=u.getHost();
   if(!"https".equals(u.getScheme())||h==null||(!h.equals("music.apple.com")&&!h.equals("itunes.apple.com"))||u.getRawUserInfo()!=null||(u.getPort()!=-1&&u.getPort()!=443)||u.getRawFragment()!=null)return null;
   String p=u.getRawPath(); if(p==null||!p.matches("(?i)/[a-z]{2}/(album|song|artist|search)(/[^\\\\]*)?"))return null;
   String lo=p.toLowerCase(Locale.ROOT);
   if(lo.contains("..")||lo.contains("//")||lo.contains("%2f")||lo.contains("%5c")||lo.contains("%2e")||p.contains("\\"))return null;
   String q=u.getRawQuery();
   if(q!=null){
    HashSet<String> seen=new HashSet<>();
    for(String part:q.split("&",-1)){int ix=part.indexOf('=');if(ix<0)return null;String key=part.substring(0,ix);
     if(!key.equals("i")&&!key.equals("term")||!seen.add(key))return null;
     String val=URLDecoder.decode(part.substring(ix+1),"UTF-8");
     if(val.length()>250||val.matches(".*[\\p{Cntrl}].*")||key.equals("i")&&!val.matches("[0-9]+"))return null;
    }
   }
   return u.toASCIIString();
  }catch(Exception invalid){return null;}
 }
 private ProviderPolicy(){}
}
