package io.github.bugbuilds.taskgrove;

import android.app.Activity;
import android.content.Intent;
import android.widget.Toast;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.GoogleAuthProvider;
import android.os.Bundle;
import android.webkit.*;
import androidx.credentials.*;
import androidx.credentials.exceptions.GetCredentialException;
import com.google.android.libraries.identity.googleid.*;
import java.io.*;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private WebView web;
    private String account="",pending="";
    private boolean openInbox;
    private void note(String text){Toast.makeText(this,text,Toast.LENGTH_LONG).show();}
    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        if(intent.getBooleanExtra("inbox",false)&&HOME.equals(web.getUrl()))web.evaluateJavascript("if(typeof inbox==='function')inbox()",null);
    }
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] grants){
        super.onRequestPermissionsResult(request,permissions,grants);
        if(request==38&&grants.length>0&&grants[0]==0&&pending.equals(account))signIn(pending);
        else note("Allow notifications in Android settings to use team alerts.");
    }
    private void enable(String uid){
        if(uid.isEmpty()||!uid.equals(account))return;
        pending=uid;
        if(android.os.Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=0)
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},38);
        else signIn(uid);
    }
    private void confirm(String token,String uid){
        if(!uid.equals(account))return;
        FirebaseAuth.getInstance().signInWithCredential(GoogleAuthProvider.getCredential(token,null))
          .addOnSuccessListener(r->{
            if(!uid.equals(account)||r.getUser()==null||!uid.equals(r.getUser().getUid())){
                Alerts.disable(this);note("Choose the Google account used in Taskgrove.");return;
            }
            if(Alerts.enable(this,uid))note("Team alerts enabled.");
            else {Alerts.disable(this);note("Check your Android notification settings.");}
          }).addOnFailureListener(e->note("Unable to enable alerts. Check your connection and try again."));
    }
    private static final String HOME = "https://appassets.androidplatform.net/index.html";
    private static final String CLIENT = "63233825578-n53iaud87kmk021aggg4qm7clu9quso4.apps.googleusercontent.com";
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setOnApplyWindowInsetsListener((v,insets)->{
            v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets;
        });
        setContentView(web);
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        openInbox=getIntent().getBooleanExtra("inbox",false);
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onJsPrompt(WebView view,String url,String message,String value,JsPromptResult result){
                if(!HOME.equals(url)||!HOME.equals(view.getUrl())||!message.startsWith("taskgrove:"))return false;
                String response="";
                switch(message){
                    case "taskgrove:account":
                        account=value;
                        if(!value.equals(Alerts.prefs(MainActivity.this).getString("uid","")))Alerts.disable(MainActivity.this);
                        if(openInbox&&!value.isEmpty()){response="inbox";openInbox=false;}
                        break;
                    case "taskgrove:status":response=Alerts.active(MainActivity.this,value)?"on":"off";break;
                    case "taskgrove:disable":Alerts.disable(MainActivity.this);break;
                    case "taskgrove:enable":view.post(()->enable(value));break;
                }
                result.confirm(response);return true;
            }
        });
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r){
                if(r.isForMainFrame()&&HOME.equals(v.getUrl())&&"mailto".equals(r.getUrl().getScheme())){
                    try{startActivity(new Intent(Intent.ACTION_SENDTO,r.getUrl()));}
                    catch(android.content.ActivityNotFoundException e){note("No email app found. Copy the invitation instead.");}
                    return true;
                }
                if(r.isForMainFrame() && r.getUrl().toString().equals("taskgrove://signin")
                        && HOME.equals(v.getUrl())) signIn("");
                return r.isForMainFrame();
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                boolean script=HOME.replace("index.html","teams.js?v=4").equals(r.getUrl().toString());
                if(script || (r.isForMainFrame() && HOME.equals(r.getUrl().toString()))){
                    try {
                        return new WebResourceResponse(script?"application/javascript":"text/html","UTF-8",getAssets().open(script?"teams.js":"index.html"));
                    } catch(IOException e){throw new IllegalStateException(e);}
                }
                return null;
            }
        });
        web.loadUrl(HOME);
    }
    private void result(String token){
        if(!isDestroyed() && HOME.equals(web.getUrl()))
            web.evaluateJavascript("nativeResult("+JSONObject.quote(token)+")",null);
    }
    private void signIn(String syncUid){
        GetSignInWithGoogleOption option = new GetSignInWithGoogleOption.Builder(CLIENT).build();
        GetCredentialRequest req = new GetCredentialRequest.Builder().addCredentialOption(option).build();
        CredentialManager.create(this).getCredentialAsync(this,req,null,this::runOnUiThread,
            new CredentialManagerCallback<GetCredentialResponse,GetCredentialException>(){
                @Override public void onResult(GetCredentialResponse res){
                    try {
                        String token=GoogleIdTokenCredential.createFrom(res.getCredential().getData()).getIdToken();
                        if(syncUid.isEmpty())result(token);else confirm(token,syncUid);
                    } catch(Exception e){result("");}
                }
                @Override public void onError(GetCredentialException e){result("");}
            });
    }
    @Override public void onDestroy(){web.destroy();super.onDestroy();}
}
