/// <reference types="@webgpu/types" preserve="true" />
import { initUNetFromBuffer } from 'oidn-webgpu';
import { resolveOIDNModelUrl, resolveOIDNAuxiliaryModelUrls, DEFAULT_OIDN_WEIGHTS_BASE_URL, OIDN_WEIGHTS_PACKAGE } from '../oidn.js';
async function fetchOIDNWeights(url, signal) {
    const response = await fetch(String(url), { signal });
    if (!response.ok) {
        throw new Error(`Failed to load OIDN weights from ${url}: ${response.status} ${response.statusText}`);
    }
    const buffer = await response.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes[0] !== 0xD7 || bytes[1] !== 0x41) {
        throw new Error(`Invalid OIDN TZA weights from ${url}: expected magic D7 41 (received non-TZA content).`);
    }
    return buffer;
}
/**
 * Loads an HDR OIDN model with albedo/normal guides on the engine's WebGPU
 * device and returns it without attaching it to a render.
 */
async function loadOIDN(engine, weightsUrl, options = {}, fetchWeights = fetchOIDNWeights) {
    await engine.init();
    const device = engine.device;
    if (engine.backend !== 'webgpu' || !device) {
        throw new Error('OIDN requires a WebGPU engine.');
    }
    const auxiliaryUrls = options.auxiliaryModelUrls;
    const weightBuffers = await Promise.all([
        engine._getWeights(String(weightsUrl), () => fetchWeights(weightsUrl, options.signal)),
        ...(auxiliaryUrls
            ? [
                engine._getWeights(String(auxiliaryUrls.albedo), () => fetchWeights(auxiliaryUrls.albedo, options.signal)),
                engine._getWeights(String(auxiliaryUrls.normal), () => fetchWeights(auxiliaryUrls.normal, options.signal))
            ]
            : [])
    ]);
    const backend = { device };
    const runtimeOptions = {
        hdrTransfer: options.hdrTransfer ?? 'pu',
        maxTileSize: options.maxTileSize,
        engine: options.engine,
        precision: options.precision,
        dynamicTile: options.dynamicTile
    };
    let denoiser;
    let albedoDenoiser;
    try {
        denoiser = await initUNetFromBuffer(weightBuffers[0], backend, {
            aux: options.aux ?? true,
            hdr: options.hdr ?? true,
            ...runtimeOptions
        });
        if (auxiliaryUrls) {
            // Auxiliary RT networks are color-only three-channel UNets. The render
            // pipeline supplies their feature-specific transfer functions.
            albedoDenoiser = await initUNetFromBuffer(weightBuffers[1], backend, {
                aux: false,
                hdr: false,
                ...runtimeOptions
            });
            const normalDenoiser = await initUNetFromBuffer(weightBuffers[2], backend, {
                aux: false,
                hdr: false,
                ...runtimeOptions
            });
            denoiser.auxiliaryDenoisers = {
                albedo: albedoDenoiser,
                normal: normalDenoiser
            };
        }
    }
    catch (error) {
        albedoDenoiser?.dispose();
        denoiser?.dispose();
        throw error;
    }
    return denoiser;
}
/** Loads an explicit HDR network URL; download failures never fall back to a CDN. */
function initializeOIDNFromURL(engine, weightsUrl, options = {}) {
    return loadOIDN(engine, weightsUrl, options);
}
let warnedBundledWeights = false;
/** Loads one of the packaged OIDN models. */
function initializeOIDN(engine, options = {}) {
    const { model = 'standard', weightsBaseUrl, auxiliaryModelUrls, ...loadOptions } = options;
    const mainUrl = resolveOIDNModelUrl(model, weightsBaseUrl);
    const defaultBundled = weightsBaseUrl === undefined && model !== 'cleanAuxLarge';
    const defaultLarge = new Set(weightsBaseUrl === undefined && model === 'cleanAuxLarge'
        ? [mainUrl, ...(!auxiliaryModelUrls ? Object.values(resolveOIDNAuxiliaryModelUrls()).map(String) : [])]
        : []);
    const fetchWeights = async (url, signal) => {
        try {
            return await fetchOIDNWeights(url, signal);
        }
        catch (error) {
            if (signal?.aborted)
                throw error;
            if (defaultBundled && String(url) === mainUrl) {
                if (!warnedBundledWeights) {
                    warnedBundledWeights = true;
                    console.warn('Bundled OIDN weights failed to load; falling back to jsDelivr. In Vite development add optimizeDeps: { exclude: ["@meimu/mutracer"] }, or pass weightsBaseUrl to self-host the weights.', error);
                }
                return fetchOIDNWeights(resolveOIDNModelUrl(model, DEFAULT_OIDN_WEIGHTS_BASE_URL), signal);
            }
            if (defaultLarge.has(String(url))) {
                throw new Error(`Failed to load ${OIDN_WEIGHTS_PACKAGE} network from ${url}. Self-host node_modules/oidn-weights/*.tza and pass weightsBaseUrl. ${error instanceof Error ? error.message : String(error)}`);
            }
            throw error;
        }
    };
    return loadOIDN(engine, mainUrl, {
        ...loadOptions,
        auxiliaryModelUrls: auxiliaryModelUrls ?? (model === 'cleanAuxLarge'
            ? resolveOIDNAuxiliaryModelUrls(weightsBaseUrl) : undefined)
    }, fetchWeights);
}
/** Internal lazy loader; both public OIDN option branches use this path. */
export function loadOIDNNetwork(engine, options) {
    if (options.weightsUrl !== undefined)
        return initializeOIDNFromURL(engine, options.weightsUrl, options);
    return initializeOIDN(engine, options);
}
