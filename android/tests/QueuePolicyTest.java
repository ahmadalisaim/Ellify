package app.ellify.player;
import java.util.*;
public final class QueuePolicyTest {
 static void check(boolean b){if(!b)throw new AssertionError();}
 public static void main(String[] args){List<String> ids=Arrays.asList("a","b","c");Random r=new Random(14);
 check(QueuePolicy.next(ids,"a",false,true,0,false,r)==1);
 check(QueuePolicy.next(ids,"c",false,true,0,false,r)==-1);
 check(QueuePolicy.next(ids,"c",false,true,1,false,r)==0);
 check(QueuePolicy.next(ids,"b",false,true,2,true,r)==1);
 check(QueuePolicy.next(ids,"b",true,false,0,false,r)==0);
 check(QueuePolicy.next(ids,"a",true,false,0,false,r)==2);
 check(QueuePolicy.next(ids,"x",false,false,0,false,r)==0);
 check(QueuePolicy.next(Collections.emptyList(),"a",false,true,1,false,r)==-1);
 for(int i=0;i<20;i++)check(QueuePolicy.next(ids,"b",false,true,1,true,r)!=1);
 System.out.println("28 native queue policy checks passed");
 }
}