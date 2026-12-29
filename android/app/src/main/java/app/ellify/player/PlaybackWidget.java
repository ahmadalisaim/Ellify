package app.ellify.player;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

/** User-added launcher controls. No library access, path/URI extras, or persisted widget metadata. */
public class PlaybackWidget extends AppWidgetProvider {
    static final String ACTION="app.ellify.player.WIDGET.";
    private static final String ID="widget_id";
    protected boolean showMetadata(){return false;}
    private ComponentName component(Context c){return new ComponentName(c,getClass());}
    static void refresh(Context c){
        try { AppWidgetManager m=AppWidgetManager.getInstance(c);
        PlaybackWidget controls=new PlaybackWidget();
        PlaybackWidget now=new NowPlayingWidget();
        controls.onUpdate(c,m,m.getAppWidgetIds(controls.component(c)));
        now.onUpdate(c,m,m.getAppWidgetIds(now.component(c))); } catch(RuntimeException ignored) { /* Launcher state never interrupts playback. */ }
    }
    @Override public void onUpdate(Context c,AppWidgetManager m,int[] ids){
        for(int id:ids)render(c,m,id,m.getAppWidgetOptions(id));
    }
    @Override public void onAppWidgetOptionsChanged(Context c,AppWidgetManager m,int id,Bundle options){render(c,m,id,options);}
    @Override public void onReceive(Context c,Intent i){
        String action=i.getAction();
        if(action==null||!action.startsWith(ACTION)){super.onReceive(c,i);return;}
        int widget=i.getIntExtra(ID,AppWidgetManager.INVALID_APPWIDGET_ID);
        AppWidgetManager m=AppWidgetManager.getInstance(c);
        boolean belongs=false;
        for(int id:m.getAppWidgetIds(component(c)))if(widget==id){belongs=true;break;}
        if(!belongs)return;
        String command=action.substring(ACTION.length());
        PlaybackService service=PlaybackService.current();
        if(service!=null&&service.widgetSnapshot().active){
            switch(command){
                case "toggle":service.widgetToggle();break;
                case "previous":service.widgetPrevious();break;
                case "next":service.widgetNext();break;
                default:return;
            }
        }
        // Stale launchers never start a media service without an active session.
        refresh(c);
    }
    private PendingIntent launch(Context c,int id){
        Intent i=new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP);
        i.setData(android.net.Uri.parse("ellify-widget://open/"+id));
        return PendingIntent.getActivity(c,id,i,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
    }
    private PendingIntent control(Context c,int id,String command){
        Intent i=new Intent(c,getClass()).setAction(ACTION+command).putExtra(ID,id);
        i.setData(android.net.Uri.parse("ellify-widget://control/"+id+"/"+command));
        return PendingIntent.getBroadcast(c,id,i,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
    }
    private void render(Context c,AppWidgetManager m,int id,Bundle options){
        PlaybackService service=PlaybackService.current();
        WidgetState snapshot=service==null?WidgetState.idle():service.widgetSnapshot();
        int width=options==null?0:options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
        int height=options==null?0:options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT);
        boolean compact=WidgetState.compact(width,height);
        RemoteViews v=new RemoteViews(c.getPackageName(),R.layout.ellify_widget);
        v.setTextViewText(R.id.widget_title,snapshot.title(showMetadata()));
        v.setTextViewText(R.id.widget_subtitle,snapshot.subtitle(showMetadata()));
        v.setViewVisibility(R.id.widget_subtitle,(compact||height>0&&height<64)?View.GONE:View.VISIBLE);
        v.setViewVisibility(R.id.widget_previous,compact?View.GONE:View.VISIBLE);
        v.setViewVisibility(R.id.widget_next,compact?View.GONE:View.VISIBLE);
        v.setImageViewResource(R.id.widget_play,snapshot.playIconIsPause()?android.R.drawable.ic_media_pause:android.R.drawable.ic_media_play);
        v.setContentDescription(R.id.widget_play,snapshot.actionLabel());
        v.setContentDescription(R.id.widget_previous,"Previous track");
        v.setContentDescription(R.id.widget_next,"Next track");
        PendingIntent open=launch(c,id);
        v.setOnClickPendingIntent(R.id.widget_open,open);
        v.setOnClickPendingIntent(R.id.widget_play,snapshot.active?control(c,id,"toggle"):open);
        v.setOnClickPendingIntent(R.id.widget_previous,snapshot.active?control(c,id,"previous"):open);
        v.setOnClickPendingIntent(R.id.widget_next,snapshot.active?control(c,id,"next"):open);
        m.updateAppWidget(id,v);
    }
}
