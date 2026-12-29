package app.ellify.player;
final class WidgetStateTest {
    static int checks=0;
    static void check(boolean b){checks++;if(!b)throw new AssertionError();}
    public static void main(String[] args){
        WidgetState idle=WidgetState.idle();check(!idle.active);check(!idle.playIconIsPause());check(idle.actionLabel().equals("Open Ellify"));check(idle.title(true).equals("Ellify"));check(!idle.subtitle(true).contains("Fixture"));
        WidgetState play=new WidgetState(true,true,"Fixture","Artist");check(play.active);check(play.playIconIsPause());check(play.actionLabel().equals("Pause playback"));check(play.title(false).equals("Ellify"));check(!play.subtitle(false).contains("Artist"));check(!play.subtitle(false).contains("Fixture"));check(play.title(true).equals("Fixture"));check(play.subtitle(true).contains("Artist"));
        WidgetState paused=new WidgetState(true,false,"Fixture","Artist");check(!paused.playIconIsPause());check(paused.actionLabel().equals("Resume playback"));check(paused.subtitle(false).contains("paused"));
        WidgetState absent=new WidgetState(false,true,"Secret track","Secret artist");check(!absent.playIconIsPause());check(!absent.title(true).contains("Secret"));check(!absent.subtitle(true).contains("Secret"));
        check(WidgetState.compact(116,64));check(!WidgetState.compact(260,54));check(!WidgetState.compact(300,75));check(!WidgetState.compact(0,0));check(new WidgetState(true,true,"x".repeat(200),"x").title(true).length()==96);
        check(!new WidgetState(true,true,"a\nb","").title(true).contains("\n"));
        System.out.println(checks+" widget state/privacy/resize policy checks passed");
    }
}
