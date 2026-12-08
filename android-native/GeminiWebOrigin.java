package com.tvhuy99.cardstudio;

import java.net.URI;

final class GeminiWebOrigin {
    static final String ORIGIN = "https://gemini.google.com";
    static final String HOME = ORIGIN + "/app";
    private static boolean matches(String url, String host) {
        try {
            URI uri=URI.create(url);
            return "https".equalsIgnoreCase(uri.getScheme()) && host.equalsIgnoreCase(uri.getHost())
                && uri.getUserInfo()==null && (uri.getPort()==-1 || uri.getPort()==443);
        } catch (RuntimeException invalid) { return false; }
    }
    static boolean isGemini(String url) { return matches(url,"gemini.google.com"); }
    static boolean isLogin(String url) { return matches(url,"accounts.google.com") || matches(url,"myaccount.google.com") || matches(url,"consent.google.com"); }
    static boolean allowed(String url) { return isGemini(url) || isLogin(url); }
}
