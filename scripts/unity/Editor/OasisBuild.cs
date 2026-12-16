// SPDX-License-Identifier: MIT
using System;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

public static class OasisBuild {
    const string Scene = "Assets/Scenes/SampleScene.unity";

    [MenuItem("OASIS/Open Ramps")]
    public static void Open() {
        if (EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
            EditorSceneManager.OpenScene(Scene);
    }

    [MenuItem("OASIS/Build Windows test player")]
    public static void Windows() {
        var previous = PlayerSettings.insecureHttpOption;
        try {
            // Local test hosts only. Never change the project's shipping policy.
            PlayerSettings.insecureHttpOption = InsecureHttpOption.DevelopmentOnly;
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
                scenes = new[] { Scene },
                locationPathName = "Build/OasisRamps.exe",
                target = BuildTarget.StandaloneWindows64,
                options = BuildOptions.Development | BuildOptions.StrictMode,
                extraScriptingDefines = new[] { "OASIS_RAMPS_TEST" }
            });
            if (report.summary.result != BuildResult.Succeeded)
                throw new Exception("OASIS player build failed: " + report.summary.result);
            Debug.Log("OASIS_BUILD_OK " + Application.unityVersion);
        } finally { PlayerSettings.insecureHttpOption = previous; }
    }
}
