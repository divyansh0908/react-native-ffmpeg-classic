#pragma once
#ifdef __cplusplus
extern "C" {
#endif
// Callbacks execute during rnff_execute; context remains owned by the caller.
typedef struct {
    void *context;
    int (*cancelled)(void *); // Return nonzero to request cancellation.
    // Frame count, fps, output time (us), bytes, bitrate (kbit/s), speed.
    void (*progress)(void *, double, double, double, double, double, double);
} RNFFCallbacks;
// Caller serializes execution and keeps callbacks alive until return.
int rnff_execute(int argc, char **argv, RNFFCallbacks callbacks);
#ifdef __cplusplus
}
#endif
