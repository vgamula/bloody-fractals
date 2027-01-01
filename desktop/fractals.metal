#include <metal_stdlib>
using namespace metal;

struct FractalFrame {
    float2 center;
    float2 step;
    float2 center_lo;
    float2 step_lo;
    uint kind;
    uint iterations;
};

float3 paletteColor(uint rgb) {
    return float3(rgb >> 16, (rgb >> 8) & 255u, rgb & 255u) / 255.0f;
}

float4 escapeColor(uint step, float magnitude, constant uint *ramp) {
    float escape = float(step) + 1.0f - log2(0.5f * log2(magnitude));
    float color = min(log2(1.0f + max(escape, 0.0f)) * 1.35f, 10.0f);
    uint band = uint(color);
    return float4(mix(paletteColor(ramp[band]), paletteColor(ramp[min(band + 1u, 10u)]), fract(color)), 1.0f);
}

kernel void fractal_pixels(
    texture2d<float, access::write> picture [[texture(0)]],
    constant FractalFrame &frame [[buffer(0)]],
    constant uint *ramp [[buffer(1)]],
    uint2 pixel [[thread_position_in_grid]]
) {
    uint2 size(picture.get_width(), picture.get_height());
    if (any(pixel >= size)) return;

    float2 point = frame.center + (float2(pixel) + 0.5f - float2(size) * 0.5f) * frame.step;
    float4 inside(float3(5.0f, 5.0f, 12.0f) / 255.0f, 1.0f);
    if (frame.kind == 0u) {
        float a = point.x - 0.25f;
        float ii = point.y * point.y;
        float q = a * a + ii;
        float bulb = point.x + 1.0f;
        if (q * (q + a) <= 0.25f * ii || bulb * bulb + ii <= 0.0625f) {
            picture.write(inside, pixel);
            return;
        }
    }

    bool julia = frame.kind == 1u;
    float2 c = julia ? float2(-0.8f, 0.156f) : point;
    float2 z = julia ? point : float2(0.0f);
    for (uint i = 0; i < frame.iterations; ++i) {
        float2 squared = z * z;
        float magnitude = squared.x + squared.y;
        if (magnitude > 256.0f) {
            picture.write(escapeColor(i, magnitude, ramp), pixel);
            return;
        }
        float crossTerm = 2.0f * z.x * z.y;
        z = float2(squared.x - squared.y, frame.kind == 2u ? abs(crossTerm) : crossTerm) + c;
    }
    picture.write(inside, pixel);
}

// Keep each coordinate and orbit component as the sum of two floats at deep zoom.
struct Precise { float hi; float lo; };

Precise normalized(float value, float error) {
    float hi = value + error;
    return {hi, error - (hi - value)};
}

Precise operator+(Precise a, Precise b) {
    float value = a.hi + b.hi;
    float v = value - a.hi;
    float error = (a.hi - (value - v)) + (b.hi - v) + a.lo + b.lo;
    return normalized(value, error);
}

Precise operator-(Precise a, Precise b) {
    return a + Precise{-b.hi, -b.lo};
}

Precise operator*(Precise a, Precise b) {
    float value = a.hi * b.hi;
    float error = fma(a.hi, b.hi, -value) + (a.hi * b.lo + a.lo * b.hi);
    return normalized(value, error);
}

Precise square(Precise a) {
    float value = a.hi * a.hi;
    float cross = a.hi * a.lo;
    return normalized(value, fma(a.hi, a.hi, -value) + (cross + cross));
}

kernel void fractal_pixels_precise(
    texture2d<float, access::write> picture [[texture(0)]],
    constant FractalFrame &frame [[buffer(0)]],
    constant uint *ramp [[buffer(1)]],
    uint2 pixel [[thread_position_in_grid]]
) {
    uint2 size(picture.get_width(), picture.get_height());
    if (any(pixel >= size)) return;

    float2 offset = float2(pixel) + 0.5f - float2(size) * 0.5f;
    Precise x = Precise{frame.center.x, frame.center_lo.x} + Precise{offset.x, 0} * Precise{frame.step.x, frame.step_lo.x};
    Precise y = Precise{frame.center.y, frame.center_lo.y} + Precise{offset.y, 0} * Precise{frame.step.y, frame.step_lo.y};
    float4 inside(float3(5.0f, 5.0f, 12.0f) / 255.0f, 1.0f);
    if (frame.kind == 0u) {
        Precise a = x - Precise{0.25f, 0};
        Precise yy = square(y);
        Precise q = square(a) + yy;
        Precise bulb = x + Precise{1.0f, 0};
        Precise cardioid = q * (q + a) - Precise{0.25f, 0} * yy;
        Precise periodTwo = square(bulb) + yy - Precise{0.0625f, 0};
        if (cardioid.hi <= 0.0f || periodTwo.hi <= 0.0f) {
            picture.write(inside, pixel);
            return;
        }
    }

    bool julia = frame.kind == 1u;
    Precise cr = julia ? Precise{-0.8f, 1.1920929e-8f} : x;
    Precise ci = julia ? Precise{0.156f, -3.2186508e-9f} : y;
    Precise zr = julia ? x : Precise{0, 0};
    Precise zi = julia ? y : Precise{0, 0};
    for (uint i = 0; i < frame.iterations; ++i) {
        Precise rr = square(zr);
        Precise ii = square(zi);
        // The high words suffice to rule out escape unless their sum is near the threshold.
        if (rr.hi + ii.hi > 255.9999f) {
            Precise magnitude = rr + ii;
            if (magnitude.hi > 256.0f || (magnitude.hi == 256.0f && magnitude.lo > 0.0f)) {
                picture.write(escapeColor(i, magnitude.hi, ramp), pixel);
                return;
            }
        }
        Precise product = zr * zi;
        if (frame.kind == 2u && product.hi < 0.0f) product = {-product.hi, -product.lo};
        zi = Precise{product.hi * 2.0f, product.lo * 2.0f} + ci;
        zr = (rr - ii) + cr;
    }
    picture.write(inside, pixel);
}
