package com.joiplay.web;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(JoiNativeRgssPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
