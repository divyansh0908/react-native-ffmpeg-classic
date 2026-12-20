#pragma once
#ifdef __cplusplus
extern "C" {
#endif
typedef struct {
    void *context;
    int (*cancelled)(void *);
    void (*progress)(void *, double, double, double, double, double, double);
} RNFFCallbacks;
// Caller serializes execution and keeps callbacks alive until return.
int rnff_execute(int argc, char **argv, RNFFCallbacks callbacks);
#ifdef __cplusplus
}
#endif
