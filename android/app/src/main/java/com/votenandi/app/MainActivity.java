package com.votenandi.app;

import android.os.Bundle;
import android.view.WindowManager;
import androidx.appcompat.app.AppCompatActivity;

public class MainActivity extends AppCompatActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // FLAG_SECURE prevents screenshots and screen recording at the
        // OS compositor level. Any screenshot attempt produces a black
        // image. Screen recording shows a black screen. This is the
        // Android equivalent of iOS Guided Access for screen capture.
        getWindow().setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE
        );
    }
}
