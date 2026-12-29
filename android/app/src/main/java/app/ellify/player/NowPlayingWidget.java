package app.ellify.player;

/** Optional widget explicitly labeled as showing title and artist on the home screen. */
public final class NowPlayingWidget extends PlaybackWidget {
    @Override protected boolean showMetadata(){return true;}
}
