package app.ellify.player;
final class ProviderPolicyTest {
 public static void main(String[] args){
  int checks=0;
  for(String good:new String[]{"https://music.apple.com/us/search?term=synthetic%20test","https://music.apple.com/nl/album/example/12345?i=67890","https://itunes.apple.com/us/song/example/12345","https://music.apple.com:443/us/artist/example/12345"}){if(ProviderPolicy.allowed(good)==null)throw new AssertionError(good);checks++;}
  for(String bad:new String[]{"http://music.apple.com/us/search?term=test","https://evil.example/us/search?term=test","https://music.apple.com.evil.example/us/song/example","https://evil@music.apple.com/us/search?term=test","https://music.apple.com:123/us/search?term=test","https://music.apple.com/us/search?term=test#bad","https://itunes.apple.com/search?term=test","https://music.apple.com/us/download/test","https://music.apple.com/us/album/../download","https://music.apple.com/us/album/%2e%2e/download","https://music.apple.com/us/search?term=test&url=evil","https://music.apple.com/us/album/example?i=1&i=2","https://music.apple.com/us/album/example?i=no","https://music.apple.com/us/search?term=%00","javascript:alert(1)"}){if(ProviderPolicy.allowed(bad)!=null)throw new AssertionError(bad);checks++;}
  System.out.println(checks+" official provider URL policy checks passed");
 }
}
