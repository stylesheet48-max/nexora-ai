const { withAndroidManifest } = require("expo/config-plugins");

/**
 * Ensures Android extracts native libraries (`libproot.so`, `libproot-loader.so`,
 * `libtalloc.so`, `libandroid-shmem.so`) into `nativeLibraryDir` so PRoot can
 * be executed directly by `LocalLinuxRuntimeModule` under Android W^X rules.
 */
module.exports = function withProotRuntime(config) {
  return withAndroidManifest(config, (nextConfig) => {
    const application = nextConfig.modResults.manifest.application?.[0];
    if (application) {
      application.$ = {
        ...application.$,
        "android:extractNativeLibs": "true",
      };
    }
    return nextConfig;
  });
};
