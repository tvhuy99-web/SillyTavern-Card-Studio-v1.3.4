package com.tvhuy99.cardstudio;

/** Require explicit completion evidence, nonempty text and four stable idle samples. */
final class GeminiWebCompletionGate {
    private String previous = "";
    private int stable;
    boolean accept(String text, boolean busy, boolean done) {
        String value=text==null?"":text.trim();
        if (busy || !done || value.isEmpty()) { previous=""; stable=0; return false; }
        if (value.equals(previous)) stable++; else { previous=value; stable=1; }
        return stable>=4;
    }
}
