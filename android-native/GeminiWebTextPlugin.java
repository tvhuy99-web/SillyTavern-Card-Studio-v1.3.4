package com.tvhuy99.cardstudio;

import android.app.Activity;
import android.graphics.Bitmap;
import android.net.http.SslError;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.function.Consumer;

@CapacitorPlugin(name = "GeminiWebText")
public class GeminiWebTextPlugin extends Plugin {
    private static final long GENERATION_MS=600_000L, PAGE_MS=30_000L, PICKER_MS=8_000L, POLL_MS=600L;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private WebView view;
    private AiStudioPanel panel;
    private boolean visible, loaded, destroyed;
    private Job active;
    private final NativeRequestLedger cancelled = new NativeRequestLedger();

    private static final class Job {
        final PluginCall call;
        final String id, prompt, model, thinking;
        final boolean catalog;
        final GeminiWebCompletionGate gate=new GeminiWebCompletionGate();
        boolean submitted;
        String last="";
        Runnable watchdog;
        Job(PluginCall call,boolean catalog) {
            this.call=call; this.catalog=catalog;
            id=call.getString("requestId","");
            prompt=call.getString("prompt","");
            model=call.getString("model","auto");
            thinking=call.getString("thinkingLevel","default");
        }
    }

    private void ui(PluginCall call,Runnable work) {
        Activity activity=getActivity();
        if(activity==null){call.reject("GEMINI_WEB_SESSION_CLOSED");return;}
        activity.runOnUiThread(()->{
            if(destroyed||activity.isDestroyed()){call.reject("GEMINI_WEB_SESSION_CLOSED");return;}
            try{work.run();}catch(RuntimeException error){
                if(active!=null&&active.call==call)fail(active,"GEMINI_WEB_NATIVE_ERROR");
                else call.reject("GEMINI_WEB_NATIVE_ERROR");
            }
        });
    }
    private void presentation(boolean show) {
        visible=show;
        if(panel!=null)panel.present(show);
        JSObject event=new JSObject();event.put("visible",show);notifyListeners("pageVisibilityChanged",event);
    }
    private void ensureView() {
        if(view!=null)return;
        view=new WebView(getActivity());
        AiStudioWebViewPolicy.configure(view,false);
        view.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);
        view.getSettings().setSupportMultipleWindows(false);
        view.setWebChromeClient(new WebChromeClient());
        view.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest request){
                return request.isForMainFrame()&&!GeminiWebOrigin.allowed(request.getUrl().toString());
            }
            @Override public void onPageStarted(WebView w,String url,Bitmap icon){
                if(w!=view)return;
                loaded=false;
                if(active!=null&&active.submitted)fail(active,"GEMINI_WEB_PAGE_CHANGED");
            }
            @Override public void onPageFinished(WebView w,String url){
                if(w!=view||!url.equals(w.getUrl()))return;
                loaded=GeminiWebOrigin.isGemini(url);
                CookieManager.getInstance().flush();
                if(loaded)evaluate("probe()",ignored->{});
            }
            @Override public void onReceivedSslError(WebView w,SslErrorHandler h,SslError e){
                h.cancel();if(active!=null)fail(active,"GEMINI_WEB_SSL_ERROR");
            }
            @Override public boolean onRenderProcessGone(WebView w,RenderProcessGoneDetail detail){
                if(w==view){if(active!=null)fail(active,"GEMINI_WEB_RENDER_PROCESS_GONE");release();}
                return true;
            }
        });
        panel=new AiStudioPanel(getActivity(),view,()->presentation(false),"Ẩn Gemini Web");
        if(!panel.attach())throw new IllegalStateException("No content root");
        presentation(visible);
        view.onResume();view.resumeTimers();
        view.loadUrl(GeminiWebOrigin.HOME);
    }

    private void evaluate(String method,ValueCallback<String> result) {
        WebView current=view;
        if(current==null||!GeminiWebOrigin.isGemini(current.getUrl())){result.onReceiveValue(null);return;}
        String code="(() => { if(location.origin !== 'https://gemini.google.com') return null; "
            +GeminiWebPageScripts.INSTALL+"; return window.__stsGeminiWeb."+method+"; })()";
        try{current.evaluateJavascript(code,raw->result.onReceiveValue(current==view&&GeminiWebOrigin.isGemini(current.getUrl())?raw:null));}
        catch(RuntimeException gone){result.onReceiveValue(null);}
    }
    private JSONObject object(String raw){try{return new JSONObject(raw);}catch(Exception invalid){return new JSONObject();}}
    private JSONArray array(String raw){try{return new JSONArray(raw);}catch(Exception invalid){return new JSONArray();}}
    private boolean owns(Job j){return !destroyed&&active==j;}
    private void eval(Job j,String method,Consumer<JSONObject> callback){
        if(!owns(j))return;
        evaluate(method,raw->{if(owns(j))callback.accept(object(raw));});
    }
    private void later(Job j,long ms,Runnable task){handler.postDelayed(()->{if(owns(j))task.run();},ms);}
    private String quote(String value){return JSONObject.quote(value);}
    private void clear(Job j){
        if(j.watchdog!=null)handler.removeCallbacks(j.watchdog);
        if(active==j)active=null;
    }
    private void fail(Job j,String error){
        if(active!=j)return;
        clear(j);
        if(view!=null){
            if(!j.catalog)evaluate("cancel("+quote(j.id)+")",ignored->{});
            evaluate("close()",ignored->{});
        }
        j.call.reject(error);
    }
    private void success(Job j,JSObject result){
        if(!owns(j))return;
        clear(j);j.call.resolve(result);
    }
    @PluginMethod public void openSession(PluginCall call){ui(call,()->{ensureView();presentation(true);JSObject r=new JSObject();r.put("opened",true);call.resolve(r);});}
    @PluginMethod public void getVisibility(PluginCall call){ui(call,()->{JSObject r=new JSObject();r.put("visible",visible);call.resolve(r);});}
    @PluginMethod public void setVisibility(PluginCall call){ui(call,()->{ensureView();presentation(Boolean.TRUE.equals(call.getBoolean("visible",false)));JSObject r=new JSObject();r.put("visible",visible);call.resolve(r);});}
    @PluginMethod public void listModels(PluginCall call){ui(call,()->begin(call,true));}
    @PluginMethod public void generate(PluginCall call){ui(call,()->begin(call,false));}
    private void begin(PluginCall call,boolean catalog){
        if(active!=null){call.reject("GEMINI_WEB_BUSY: Một yêu cầu Gemini Web khác đang chạy.");return;}
        Job j=new Job(call,catalog);
        if(!catalog&&(!NativeRequestLedger.valid(j.id)||j.prompt.isBlank()||j.prompt.length()>2_000_000||
            !j.model.matches("auto|default|gemini-[a-z0-9._-]{1,120}")||
            !j.thinking.matches("default|low|medium|high|standard|extended"))){call.reject("GEMINI_WEB_INVALID_REQUEST");return;}
        if(!catalog&&cancelled.isCancelled(j.id)){call.reject("GEMINI_WEB_CANCELLED");return;}
        active=j; j.watchdog=()->fail(j,"GEMINI_WEB_TIMEOUT: Hết thời gian chờ Gemini Web.");
        handler.postDelayed(j.watchdog,catalog?45_000L:GENERATION_MS+PAGE_MS+3*PICKER_MS);
        boolean existed=view!=null;
        ensureView();
        if(!catalog&&existed){
            // A full Card Studio prompt must not inherit another web conversation.
            loaded=false;view.loadUrl(GeminiWebOrigin.HOME);
        }
        waitPage(j,SystemClock.elapsedRealtime()+PAGE_MS);
    }
    private void waitPage(Job j,long deadline){
        if(!owns(j))return;
        if(GeminiWebOrigin.isLogin(view.getUrl())){
            presentation(true);fail(j,"GEMINI_WEB_LOGIN_REQUIRED: Đăng nhập Google trên trang Gemini rồi thử lại.");return;
        }
        if(SystemClock.elapsedRealtime()>=deadline){presentation(true);fail(j,"GEMINI_WEB_NOT_READY: Mở trang Gemini Web để kiểm tra đăng nhập.");return;}
        if(!loaded){later(j,350,()->waitPage(j,deadline));return;}
        eval(j,"probe()",probe->{
            if(probe.optBoolean("ready")&&!probe.optBoolean("busy")&&(j.catalog||(probe.optInt("responses",-1)==0&&"/app".equals(probe.optString("path").replaceAll("/$",""))))){
                if(j.catalog)catalog(j);
                else select(j,"model",j.model,()->select(j,"thinking",j.thinking,()->prepare(j)));
            }else later(j,350,()->waitPage(j,deadline));
        });
    }
    private void catalog(Job j){
        eval(j,"open('model')",opened->{
            if(!opened.optBoolean("ok")){fail(j,"GEMINI_WEB_MODEL_MENU_UNAVAILABLE");return;}
            catalogPoll(j,SystemClock.elapsedRealtime()+PICKER_MS,"",0);
        });
    }
    private void catalogPoll(Job j,long deadline,String previous,int stable){
        if(SystemClock.elapsedRealtime()>=deadline){fail(j,"GEMINI_WEB_MODEL_EMPTY");return;}
        evaluate("options('model')",raw->{
            if(!owns(j))return;
            JSONArray models=array(raw);
            String signature=models.toString();
            int next=models.length()>0&&signature.equals(previous)?stable+1:0;
            if(next>=2){
                JSObject result=new JSObject();result.put("models",models);
                eval(j,"close()",ignored->success(j,result));
            }else later(j,250,()->catalogPoll(j,deadline,signature,next));
        });
    }
    private void select(Job j,String kind,String key,Runnable next){
        if("default".equals(key)||"auto".equals(key)){next.run();return;}
        String args=quote(kind)+","+quote(key);
        eval(j,"verify("+args+")",current->{
            if(current.optBoolean("ok")){eval(j,"close()",ignored->next.run());return;}
            eval(j,"open("+quote(kind)+")",opened->{
                if(!opened.optBoolean("ok")){selectionFailure(j,kind);return;}
                chooseWhenReady(j,kind,key,SystemClock.elapsedRealtime()+PICKER_MS,next);
            });
        });
    }
    private void chooseWhenReady(Job j,String kind,String key,long deadline,Runnable next){
        if(SystemClock.elapsedRealtime()>=deadline){selectionFailure(j,kind);return;}
        evaluate("options("+quote(kind)+")",raw->{
            if(!owns(j))return;
            JSONArray options=array(raw);int matches=0;
            for(int i=0;i<options.length();i++){JSONObject row=options.optJSONObject(i);if(row!=null&&key.equals(row.optString("id")))matches++;}
            if(matches==1)eval(j,"choose("+quote(kind)+","+quote(key)+")",chosen->{
                if(!chosen.optBoolean("ok")){selectionFailure(j,kind);return;}
                later(j,300,()->verify(j,kind,key,SystemClock.elapsedRealtime()+PICKER_MS,next));
            });
            else later(j,250,()->chooseWhenReady(j,kind,key,deadline,next));
        });
    }
    private void verify(Job j,String kind,String key,long deadline,Runnable next){
        if(SystemClock.elapsedRealtime()>=deadline){selectionFailure(j,kind);return;}
        eval(j,"verify("+quote(kind)+","+quote(key)+")",checked->{
            if(checked.optBoolean("ok"))eval(j,"close()",ignored->next.run());
            else later(j,250,()->verify(j,kind,key,deadline,next));
        });
    }
    private void selectionFailure(Job j,String kind){fail(j,"GEMINI_WEB_"+("model".equals(kind)?"MODEL":"THINKING")+"_UNAVAILABLE: Không xác nhận được lựa chọn trên trang Gemini.");}
    private void prepare(Job j){
        eval(j,"prepare("+quote(j.id)+","+quote(j.prompt)+")",prepared->{
            if(!prepared.optBoolean("ok")){fail(j,"GEMINI_WEB_INPUT_NOT_READY");return;}
            later(j,350,()->eval(j,"send("+quote(j.id)+")",sent->{
                if(!sent.optBoolean("ok")){fail(j,"GEMINI_WEB_SEND_UNCONFIRMED");return;}
                j.submitted=true;
                later(j,POLL_MS,()->poll(j,SystemClock.elapsedRealtime()+GENERATION_MS));
            }));
        });
    }
    private void poll(Job j,long deadline){
        if(!owns(j))return;
        if(SystemClock.elapsedRealtime()>=deadline){fail(j,"GEMINI_WEB_TIMEOUT: Gemini chưa hoàn tất phản hồi.");return;}
        eval(j,"poll("+quote(j.id)+")",result->{
            if(!j.id.equals(result.optString("id"))||result.optBoolean("cancelled")||!result.optString("error").isEmpty()){
                fail(j,"GEMINI_WEB_RESPONSE_INTERRUPTED");return;
            }
            String text=result.optString("text","");
            if(!text.isBlank()&&!text.equals(j.last)){
                j.last=text;JSObject event=new JSObject();event.put("requestId",j.id);event.put("text",text);event.put("replace",true);notifyListeners("textProgress",event);
            }
            if(j.gate.accept(text,result.optBoolean("busy"),result.optBoolean("done"))){
                eval(j,"complete("+quote(j.id)+")",ignored->{JSObject response=new JSObject();response.put("text",text);success(j,response);});
            }else later(j,POLL_MS,()->poll(j,deadline));
        });
    }
    @PluginMethod public void cancel(PluginCall call){ui(call,()->{
        String id=call.getString("requestId","");
        cancelled.cancel(id);
        if(active!=null&&!id.isBlank()&&id.equals(active.id))fail(active,"GEMINI_WEB_CANCELLED");
        call.resolve();
    });}
    private void release(){
        if(panel!=null)panel.detach();panel=null;
        if(view!=null)AiStudioWebViewPolicy.destroy(view);
        view=null;loaded=false;
    }
    @Override protected void handleOnDestroy(){
        if(active!=null)fail(active,"GEMINI_WEB_SESSION_CLOSED");
        destroyed=true;handler.removeCallbacksAndMessages(null);release();super.handleOnDestroy();
    }
}
