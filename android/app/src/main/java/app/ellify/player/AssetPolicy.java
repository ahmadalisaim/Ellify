package app.ellify.player;

import java.util.Locale;
import java.util.regex.Pattern;

/** Only resources packaged with the app are permitted at this HTTPS origin. */
final class AssetPolicy {
    static final String HOST = "appassets.androidplatform.net";
    static final String HOME = "https://" + HOST + "/assets/index.html";
    private static final Pattern SAFE = Pattern.compile("[A-Za-z0-9_-][A-Za-z0-9_./-]*");
    static String asset(String scheme, String host, int port, String method, String encodedPath) {
        if (!"https".equals(scheme) || !HOST.equals(host) || port != -1 || !"GET".equals(method)
                || encodedPath == null || !encodedPath.startsWith("/assets/")) return null;
        String p = encodedPath.substring(8);
        if (!SAFE.matcher(p).matches() || p.contains("..") || p.contains("//") || p.endsWith("/")) return null;
        return mime(p) == null ? null : p;
    }
    static String mime(String filename) {
        String n = filename.toLowerCase(Locale.ROOT);
        if (n.endsWith(".html")) return "text/html";
        if (n.endsWith(".css")) return "text/css";
        if (n.endsWith(".js") || n.endsWith(".mjs")) return "application/javascript";
        if (n.endsWith(".svg")) return "image/svg+xml";
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".webp")) return "image/webp";
        if (n.endsWith(".jpg") || n.endsWith(".jpeg")) return "image/jpeg";
        if (n.endsWith(".woff2")) return "font/woff2";
        if (n.endsWith(".json") || n.endsWith(".webmanifest")) return "application/json";
        return null;
    }
    private AssetPolicy() {}
}
