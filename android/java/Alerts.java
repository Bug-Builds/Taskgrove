package io.github.bugbuilds.taskgrove;

import android.app.*;
import android.app.job.*;
import android.content.*;
import android.os.*;
import com.google.android.gms.tasks.Tasks;
import com.google.firebase.auth.*;
import com.google.firebase.database.*;
import java.util.*;
import java.util.concurrent.TimeUnit;

/** Opt-in, periodic checks. Neither task titles nor comment text is stored in notifications. */
public final class Alerts extends JobService {
    static final int JOB=2301;
    static final String CHANNEL="team_changes";
    static SharedPreferences prefs(Context c){return c.getSharedPreferences("alerts",MODE_PRIVATE);}
    static boolean active(Context c,String uid){
        FirebaseUser u=FirebaseAuth.getInstance().getCurrentUser();
        return u!=null && u.getUid().equals(uid) && uid.equals(prefs(c).getString("uid",""))
            && c.getSystemService(NotificationManager.class).areNotificationsEnabled();
    }
    static void disable(Context c){
        c.getSystemService(JobScheduler.class).cancel(JOB);
        c.getSystemService(NotificationManager.class).cancel(JOB);
        prefs(c).edit().clear().apply();
        FirebaseAuth.getInstance().signOut();
    }
    static boolean enable(Context c,String uid){
        NotificationManager nm=c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL,"Team updates",NotificationManager.IMPORTANCE_DEFAULT));
        if(!nm.areNotificationsEnabled())return false;
        prefs(c).edit().putString("uid",uid).putLong("start",System.currentTimeMillis()).apply();
        JobScheduler js=c.getSystemService(JobScheduler.class);
        ComponentName cn=new ComponentName(c,Alerts.class);
        JobInfo job=new JobInfo.Builder(JOB,cn).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setPersisted(true).setPeriodic(30*60*1000L).build();
        if(js.schedule(job)!=JobScheduler.RESULT_SUCCESS){disable(c);return false;}
        js.schedule(new JobInfo.Builder(JOB+1,cn).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build());
        return true;
    }
    private volatile Thread worker;
    private DataSnapshot read(Query query) throws Exception{
        if(Thread.currentThread()!=worker)throw new InterruptedException();
        return Tasks.await(query.get(),15,TimeUnit.SECONDS);
    }
    private int changes(DatabaseReference root,String path,String uid,long last) throws Exception{
        int count=0;
        for(DataSnapshot item:read(root.child(path+"/activity").orderByChild("at").startAt((double)last+1).limitToLast(30)).getChildren()){
            if(!uid.equals(item.child("actor").getValue()))count++;
        }
        return count;
    }
    private void check(String uid,String email) throws Exception{
        SharedPreferences p=prefs(this);
        DatabaseReference root=FirebaseDatabase.getInstance().getReference();
        long now=System.currentTimeMillis(),since=p.getLong("start",now);
        Set<String> current=new HashSet<>();
        for(DataSnapshot i:read(root.child("invites/"+email.toLowerCase(Locale.ROOT).replace('.',','))).getChildren())
            current.add(i.getKey());
        Set<String> fresh=new HashSet<>(current);
        fresh.removeAll(p.getStringSet("pending",Collections.emptySet()));
        int count=0;
        DataSnapshot profile=read(root.child("profiles/"+uid));
        for(DataSnapshot entry:profile.child("rooms").getChildren()){
            String rid=entry.getKey(),path="rooms/"+rid;
            if(!rid.matches("[a-zA-Z0-9_-]{1,128}"))continue;
            try{
                DataSnapshot groups=read(root.child(path+"/groups"));
                count+=changes(root,path,uid,Math.max(since,readAt(profile,rid)));
                for(DataSnapshot group:groups.getChildren()){
                    if(Boolean.TRUE.equals(group.child("private").getValue())&&Boolean.TRUE.equals(group.child("people/"+uid).getValue())){
                        String gid=group.getKey();
                        count+=changes(root,"privateBoards/"+rid+"/"+gid,uid,Math.max(since,readAt(profile,rid+"_"+gid)));
                    }
                }
            }catch(java.util.concurrent.ExecutionException e){
                if(!String.valueOf(e.getCause()).toLowerCase(Locale.ROOT).contains("permission"))throw e;
            }
        }
        if(!active(this,uid)||Thread.currentThread()!=worker)return;
        if(count>0||!fresh.isEmpty()){
            Intent open=new Intent(this,MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("inbox",true);
            PendingIntent tap=PendingIntent.getActivity(this,JOB,open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
            String message=!fresh.isEmpty()?"You have new workspace invitations.":"New activity in your teams. Open Taskgrove to review.";
            Notification n=new Notification.Builder(this,CHANNEL).setContentTitle("Taskgrove")
               .setContentText(message).setSmallIcon(R.drawable.logo).setVisibility(Notification.VISIBILITY_PRIVATE)
               .setContentIntent(tap).setAutoCancel(true).build();
            getSystemService(NotificationManager.class).notify(JOB,n);
        }
        p.edit().putLong("start",now).putStringSet("pending",current).apply();
    }
    private long readAt(DataSnapshot profile,String key){
        Object value=profile.child("read/"+key).getValue();
        return value instanceof Number?((Number)value).longValue():0;
    }
    @Override public boolean onStartJob(JobParameters params){
        FirebaseUser user=FirebaseAuth.getInstance().getCurrentUser();
        if(user==null||user.getEmail()==null||!active(this,user.getUid()))return false;
        worker=new Thread(()->{
            try{check(user.getUid(),user.getEmail());}catch(Exception ignored){/* Retry on next scheduled check. */}
            if(Thread.currentThread()==worker)jobFinished(params,false);
        });
        worker.start();return true;
    }
    @Override public boolean onStopJob(JobParameters params){
        Thread t=worker;worker=null;if(t!=null)t.interrupt();return false;
    }
}
