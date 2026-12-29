package app.ellify.player;

/** Pure widget presentation policy; no persisted metadata or arbitrary paths. */
final class WidgetState {
    final boolean active,playing;
    private final String track,artist;
    WidgetState(boolean active,boolean playing,String track,String artist){
        this.active=active;this.playing=active&&playing;
        this.track=clean(track);this.artist=clean(artist);
    }
    static WidgetState idle(){return new WidgetState(false,false,"","");}
    boolean playIconIsPause(){return playing;}
    String actionLabel(){return !active?"Open Ellify":playing?"Pause playback":"Resume playback";}
    String title(boolean metadata){return active&&metadata&&!track.isEmpty()?track:"Ellify";}
    String subtitle(boolean metadata){if(!active)return "Open your music library";if(metadata&&!artist.isEmpty())return artist+" · "+(playing?"Playing":"Paused");return playing?"Playing local music":"Playback paused";}
    static boolean compact(int width,int height){return width>0&&width<235||height>0&&height<48;}
    private static String clean(String s){if(s==null)return "";String t=s.replaceAll("[\\p{Cntrl}]+"," ").trim();return t.substring(0,Math.min(96,t.length()));}
}
