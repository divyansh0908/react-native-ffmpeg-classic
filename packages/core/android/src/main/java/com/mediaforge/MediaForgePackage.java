package com.mediaforge;

import com.facebook.react.BaseReactPackage;
import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.module.model.ReactModuleInfo;
import com.facebook.react.module.model.ReactModuleInfoProvider;
import java.util.Collections;

/** Registers the generated native core TurboModule for Android autolinking. */
public final class MediaForgePackage extends BaseReactPackage {
    @Override public NativeModule getModule(String name, ReactApplicationContext context) {
        return MediaForgeModule.NAME.equals(name) ? new MediaForgeModule(context) : null;
    }

    @Override public ReactModuleInfoProvider getReactModuleInfoProvider() {
        String name = MediaForgeModule.NAME;
        return () -> Collections.singletonMap(name,
            new ReactModuleInfo(name, MediaForgeModule.class.getName(), false, false, false, true));
    }
}
