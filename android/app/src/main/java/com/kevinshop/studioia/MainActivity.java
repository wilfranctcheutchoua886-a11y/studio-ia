package com.kevinshop.studioia;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.IOException;
import java.io.InputStream;
import java.util.Scanner;

public class MainActivity extends Activity {
    // Adresse d'origine donnée à la page embarquée (nécessaire pour l'API et le stockage).
    private static final String BASE = "https://wilfranctcheutchoua886-a11y.github.io/studio-ia/";
    private static final int CHOIX = 1;
    private WebView web;
    private ValueCallback<Uri[]> retour;

    @Override
    protected void onCreate(Bundle etat) {
        super.onCreate(etat);
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.setWebViewClient(new WebViewClient() {
            // Les liens de téléchargement s'ouvrent dans le navigateur.
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl()));
                } catch (ActivityNotFoundException ignore) { }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (retour != null) retour.onReceiveValue(null);
                retour = cb;
                try {
                    startActivityForResult(p.createIntent(), CHOIX);
                } catch (ActivityNotFoundException e) {
                    retour = null;
                    return false;
                }
                return true;
            }
        });
        setContentView(web);
        try (InputStream in = getAssets().open("index.html");
             Scanner s = new Scanner(in, "UTF-8").useDelimiter("\\A")) {
            web.loadDataWithBaseURL(BASE, s.next(), "text/html", "UTF-8", null);
        } catch (IOException e) {
            web.loadUrl(BASE);
        }
    }

    @Override
    protected void onActivityResult(int code, int resultat, Intent data) {
        super.onActivityResult(code, resultat, data);
        if (code == CHOIX && retour != null) {
            retour.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultat, data));
            retour = null;
        }
    }
}
