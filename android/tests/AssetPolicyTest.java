package app.ellify.player;

public final class AssetPolicyTest {
    private static void expect(boolean v) { if (!v) throw new AssertionError(); }
    public static void main(String[] args) {
        String host = AssetPolicy.HOST;
        for (String p : new String[]{"index.html","style.css","app.js","store.js","icon.svg","icons/a.png"})
            expect(p.equals(AssetPolicy.asset("https", host, -1, "GET", "/assets/" + p)));
        for (String p : new String[]{"/assets/../foo.js","/assets/%2e%2e/foo.js","/assets//a.js",
                "/secret.js","/assets/file.key","/assets/","/assets/user\\name.js","/assets/.env"})
            expect(AssetPolicy.asset("https", host, -1, "GET", p) == null);
        expect(AssetPolicy.asset("https", "evil.example", -1, "GET", "/assets/index.html") == null);
        expect(AssetPolicy.asset("http", host, -1, "GET", "/assets/app.js") == null);
        expect(AssetPolicy.asset("https", host, 443, "GET", "/assets/app.js") == null);
        expect(AssetPolicy.asset("https", host, -1, "POST", "/assets/app.js") == null);
        expect("application/javascript".equals(AssetPolicy.mime("store.js")));
        System.out.println("19 asset URL / module MIME checks passed");
    }
}
