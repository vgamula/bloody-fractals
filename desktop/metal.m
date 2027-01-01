#import <Foundation/Foundation.h>
#import <Metal/Metal.h>
#include <stdint.h>
#include <simd/simd.h>

typedef struct {
    vector_float2 center;
    vector_float2 step;
    vector_float2 center_lo;
    vector_float2 step_lo;
    uint32_t kind;
    uint32_t iterations;
} FractalFrame;

@interface FractalMetal : NSObject
@property (nonatomic, strong) id<MTLDevice> device;
@property (nonatomic, strong) id<MTLCommandQueue> queue;
@property (nonatomic, strong) id<MTLComputePipelineState> pipeline;
@property (nonatomic, strong) id<MTLComputePipelineState> precisePipeline;
@property (nonatomic, strong) id<MTLCommandBuffer> pending;
@property (nonatomic, strong) id<MTLTexture> pendingView;
@property (nonatomic, strong) id<MTLTexture> readyView;
@end

@implementation FractalMetal
@end

uint64_t fractal_metal_open(void) {
    @autoreleasepool {
        id<MTLDevice> device = MTLCreateSystemDefaultDevice();
        NSURL *url = [[NSBundle mainBundle] URLForResource:@"fractals" withExtension:@"metal"];
        if (!device || !url) return 0;

        NSString *source = [NSString stringWithContentsOfURL:url encoding:NSUTF8StringEncoding error:nil];
        if (!source) return 0;
        MTLCompileOptions *options = [MTLCompileOptions new];
        options.mathMode = MTLMathModeSafe;
        id<MTLLibrary> lib = [device newLibraryWithSource:source options:options error:nil];
        id<MTLFunction> kernel = [lib newFunctionWithName:@"fractal_pixels"];
        id<MTLFunction> precise = [lib newFunctionWithName:@"fractal_pixels_precise"];
        if (!kernel || !precise) return 0;
        id<MTLComputePipelineState> pipeline = [device newComputePipelineStateWithFunction:kernel error:nil];
        id<MTLComputePipelineState> precisePipeline = [device newComputePipelineStateWithFunction:precise error:nil];
        id<MTLCommandQueue> queue = [device newCommandQueue];
        if (!pipeline || !precisePipeline || !queue) return 0;

        FractalMetal *gpu = [FractalMetal new];
        gpu.device = device;
        gpu.pipeline = pipeline;
        gpu.precisePipeline = precisePipeline;
        gpu.queue = queue;
        return (uint64_t)(uintptr_t)(__bridge_retained void *)gpu;
    }
}

void fractal_metal_close(uint64_t handle) {
    if (handle) (void)CFBridgingRelease((CFTypeRef)(uintptr_t)handle);
}

uint32_t fractal_metal_submit(uint64_t handle, uint32_t width, uint32_t height,
                             uint32_t kind, uint32_t iterations, double x, double y,
                             double scale, double yDirection, uint32_t precise,
                             const uint32_t *ramp, size_t colors) {
    @autoreleasepool {
        FractalMetal *gpu = (__bridge FractalMetal *)(void *)(uintptr_t)handle;
        if (!gpu || gpu.pending || colors != 11 || !width || !height) return 0;

        // Each submission owns a fresh texture. The compositor can still sample its previous frame.
        MTLTextureDescriptor *desc = [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatRGBA8Unorm
                                                                                     width:width height:height mipmapped:NO];
        desc.storageMode = MTLStorageModePrivate;
        desc.usage = MTLTextureUsageShaderWrite | MTLTextureUsageShaderRead | MTLTextureUsagePixelFormatView;
        id<MTLTexture> target = [gpu.device newTextureWithDescriptor:desc];
        id<MTLTexture> view = [target newTextureViewWithPixelFormat:MTLPixelFormatRGBA8Unorm_sRGB];
        id<MTLCommandBuffer> command = [gpu.queue commandBuffer];
        id<MTLComputeCommandEncoder> encoder = [command computeCommandEncoder];
        if (!view || !encoder) return 0;

        const double yStep = scale * yDirection;
        FractalFrame frame = {
            .center = { (float)x, (float)y },
            .step = { (float)scale, (float)yStep },
            .center_lo = { (float)(x - (double)(float)x), (float)(y - (double)(float)y) },
            .step_lo = { (float)(scale - (double)(float)scale), (float)(yStep - (double)(float)yStep) },
            .kind = kind,
            .iterations = iterations,
        };
        id<MTLComputePipelineState> pipeline = precise ? gpu.precisePipeline : gpu.pipeline;
        [encoder setComputePipelineState:pipeline];
        [encoder setTexture:target atIndex:0];
        [encoder setBytes:&frame length:sizeof(frame) atIndex:0];
        [encoder setBytes:ramp length:colors * sizeof(*ramp) atIndex:1];
        NSUInteger columns = pipeline.threadExecutionWidth;
        NSUInteger rows = MIN(precise ? 4u : 8u, pipeline.maxTotalThreadsPerThreadgroup / columns);
        [encoder dispatchThreads:MTLSizeMake(width, height, 1)
            threadsPerThreadgroup:MTLSizeMake(columns, rows, 1)];
        [encoder endEncoding];
        gpu.pending = command;
        gpu.pendingView = view;
        [command commit];
        return 1;
    }
}

uint32_t fractal_metal_take(uint64_t handle, uint64_t *texture) {
    FractalMetal *gpu = (__bridge FractalMetal *)(void *)(uintptr_t)handle;
    if (!gpu.pending) return 0;
    MTLCommandBufferStatus status = gpu.pending.status;
    if (status < MTLCommandBufferStatusCompleted) return 0;
    gpu.pending = nil;
    if (status == MTLCommandBufferStatusError) {
        gpu.pendingView = nil;
        return 2;
    }
    gpu.readyView = gpu.pendingView;
    gpu.pendingView = nil;
    *texture = (uint64_t)(uintptr_t)(__bridge void *)gpu.readyView;
    return 1;
}
