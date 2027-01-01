package com.daycount.tv;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Plain GET for the page, which cannot read most broadcasters' servers itself (no CORS). */
final class Net {
    private static final int TIMEOUT_MS = 10000;
    private static final int MAX_REDIRECTS = 5;

    static final class Reply {
        int status;
        String reason, type, charset, url;
        InputStream body;
    }

    /** Follows redirects by hand: HttpURLConnection will not go from http to https. */
    static Reply get(String address, String range) throws IOException {
        URL url = new URL(address);
        for (int i = 0; i <= MAX_REDIRECTS; i++) {
            if (!url.getProtocol().equals("http") && !url.getProtocol().equals("https")) {
                throw new IOException("unsupported address");
            }
            HttpURLConnection c = (HttpURLConnection) url.openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(TIMEOUT_MS);
            c.setReadTimeout(TIMEOUT_MS);
            if (range != null) c.setRequestProperty("Range", range);
            int status = c.getResponseCode();
            String to = c.getHeaderField("Location");
            if (status >= 300 && status < 400) {
                c.disconnect();
                if (to == null) throw new IOException("redirect without an address");
                url = new URL(url, to);
                continue;
            }
            Reply r = new Reply();
            r.status = status;
            r.reason = c.getResponseMessage() == null || c.getResponseMessage().isEmpty() ? "OK" : c.getResponseMessage();
            String type = c.getContentType() == null ? "application/octet-stream" : c.getContentType();
            r.type = type.split(";")[0].trim();
            r.charset = type.startsWith("text/") ? "utf-8" : null;
            r.url = url.toString();
            r.body = status >= 400 ? c.getErrorStream() : c.getInputStream();
            if (r.body == null) r.body = new ByteArrayInputStream(new byte[0]);
            return r;
        }
        throw new IOException("too many redirects");
    }

    private Net() {}
}
