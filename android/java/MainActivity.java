package io.github.bugbuilds.taskgrove;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.*;
import androidx.credentials.*;
import androidx.credentials.exceptions.GetCredentialException;
import com.google.android.libraries.identity.googleid.*;
import java.io.*;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private WebView web;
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
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r){
                if(r.isForMainFrame() && r.getUrl().toString().equals("taskgrove://signin")
                        && HOME.equals(v.getUrl())) signIn();
                return r.isForMainFrame();
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                boolean script=HOME.replace("index.html","teams.js").equals(r.getUrl().toString());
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
    private void signIn(){
        GetSignInWithGoogleOption option = new GetSignInWithGoogleOption.Builder(CLIENT).build();
        GetCredentialRequest req = new GetCredentialRequest.Builder().addCredentialOption(option).build();
        CredentialManager.create(this).getCredentialAsync(this,req,null,this::runOnUiThread,
            new CredentialManagerCallback<GetCredentialResponse,GetCredentialException>(){
                @Override public void onResult(GetCredentialResponse res){
                    try {
                        result(GoogleIdTokenCredential.createFrom(res.getCredential().getData()).getIdToken());
                    } catch(Exception e){result("");}
                }
                @Override public void onError(GetCredentialException e){result("");}
            });
    }
    @Override public void onDestroy(){web.destroy();super.onDestroy();}
}
