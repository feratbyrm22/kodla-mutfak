import { allocateAovId, validateAovId } from './aovId.js';
import { materialDefault, applyMaterialParams } from './openPbrSchema.js';
// Shared material state; browser texture types are refined by the public facade.
const aovIds = new WeakMap();
export default class MaterialState {
    /** Stable unsigned material ID, excluding 0xFFFFFFFF. Default process-unique monotonic ID; assign before committing the scene. */
    get aovId() { return aovIds.get(this); }
    set aovId(value) { aovIds.set(this, validateAovId(value)); }
    /** Creates a material. Omitted properties use their documented defaults. */
    constructor(params = {}) {
        aovIds.set(this, allocateAovId());
        applyMaterialParams(this, params);
        if (params.aovId !== undefined)
            this.aovId = validateAovId(params.aovId);
    }
    // Base
    /** Multiplier of diffuse reflection and metallic normal-incidence color; does not scale dielectric specular, transmission or subsurface. Default `1`. */
    baseWeight = materialDefault('baseWeight');
    /** Diffuse/metal color. Default `[0.8, 0.8, 0.8]`. */
    baseColor = materialDefault('baseColor');
    /** Oren-Nayar style roughness of the diffuse lobe. Default `0`. */
    baseDiffuseRoughness = materialDefault('baseDiffuseRoughness');
    /** `0` dielectric, `1` metal. Default `0`. */
    baseMetalness = materialDefault('baseMetalness');
    // Specular
    /** Dielectric specular strength (via IOR) and overall metallic Fresnel multiplier. Default `1`. */
    specularWeight = materialDefault('specularWeight');
    /** Dielectric specular tint and metallic F82 near-grazing tint. Default `[1, 1, 1]`. */
    specularColor = materialDefault('specularColor');
    /** Microfacet roughness, `0` mirror to `1` rough; retains source perceptual roughness in `gltf` anisotropy mode. Default `0.3`. */
    specularRoughness = materialDefault('specularRoughness');
    /** Index of refraction. Default `1.5`. */
    specularIor = materialDefault('specularIor');
    /**
     * GGX anisotropy strength, 0 to 1 (requires tangents); native OpenPBR or source glTF strength according to specularAnisotropyModel. Default `0`.
     * @deprecated Use specularRoughnessAnisotropy.
     */
    specularAnisotropy = materialDefault('specularAnisotropy');
    // Transmission
    /** `1` makes the dielectric base fully transmissive (glass). Default `0`. */
    transmissionWeight = materialDefault('transmissionWeight');
    /** Transmission tint, or the medium color at `transmissionDepth`. Default `[1, 1, 1]`. */
    transmissionColor = materialDefault('transmissionColor');
    /** Depth at which `transmissionColor` is reached; `0` tints at the surface. Default `0`. */
    transmissionDepth = materialDefault('transmissionDepth');
    /** Volume scattering color of the transmissive medium. Default `[0, 0, 0]`. */
    transmissionScatter = materialDefault('transmissionScatter');
    /** Henyey-Greenstein anisotropy of the medium, -1 to 1. Default `0`. */
    transmissionScatterAnisotropy = materialDefault('transmissionScatterAnisotropy');
    /** Nonnegative dispersion strength; values above `1` are supported. `0` disables wavelength-dependent refraction. Default `0`. */
    transmissionDispersionScale = materialDefault('transmissionDispersionScale');
    /** Abbe number controlling dispersion. Default `20`. */
    transmissionDispersionAbbeNumber = materialDefault('transmissionDispersionAbbeNumber');
    // Subsurface
    /** Subsurface scattering weight. Default `0`. */
    subsurfaceWeight = materialDefault('subsurfaceWeight');
    /** Subsurface color. Default `[0.8, 0.8, 0.8]`. */
    subsurfaceColor = materialDefault('subsurfaceColor');
    /** Mean free path in scene units. Default `1`. */
    subsurfaceRadius = materialDefault('subsurfaceRadius');
    /** Per-channel multiplier of `subsurfaceRadius`. Default `[1, 0.5, 0.25]`. */
    subsurfaceRadiusScale = materialDefault('subsurfaceRadiusScale');
    /**
     * Scattering anisotropy, -1 to 1. Default `0`.
     * @deprecated Use subsurfaceScatterAnisotropy.
     */
    subsurfaceAnisotropy = materialDefault('subsurfaceAnisotropy');
    // Fuzz (sheen)
    /** Fuzz (sheen) layer weight. Default `0`. */
    fuzzWeight = materialDefault('fuzzWeight');
    /** Fuzz reflection color; substrate attenuation uses white fuzz albedo. Default `[1, 1, 1]`. */
    fuzzColor = materialDefault('fuzzColor');
    /** Fuzz roughness; imported from Three.js `sheenRoughness`. Default `0.5`. */
    fuzzRoughness = materialDefault('fuzzRoughness');
    // Coat
    /** Clear coat weight. Default `0`. */
    coatWeight = materialDefault('coatWeight');
    /** Squared coat transmittance at normal incidence; colors the base and emission, not coat reflection. Default `[1, 1, 1]`. */
    coatColor = materialDefault('coatColor');
    /** Coat roughness. Default `0`. */
    coatRoughness = materialDefault('coatRoughness');
    /**
     * OpenPBR GGX coat anisotropy, 0 to 1; uses the base geometry tangent. Default `0`.
     * @deprecated Use coatRoughnessAnisotropy.
     */
    coatAnisotropy = materialDefault('coatAnisotropy');
    /** Coat index of refraction. Default `1.6`. */
    coatIor = materialDefault('coatIor');
    /** Internal-reflection darkening: 0 compensates darkening, 1 is physical; absorption remains at 0. Default `1`. */
    coatDarkening = materialDefault('coatDarkening');
    // Thin film
    /** Thin-film interference weight (iridescence). Default `0`. */
    thinFilmWeight = materialDefault('thinFilmWeight');
    /** Film thickness in micrometres; maximum endpoint when thinFilmMap is present. Default `0.5`. */
    thinFilmThickness = materialDefault('thinFilmThickness');
    /** Film index of refraction. Default `1.4`. */
    thinFilmIor = materialDefault('thinFilmIor');
    /** Thickness at a thinFilmMap sample of zero, in micrometres; ignored without a map. May exceed thinFilmThickness. Default `0`. */
    thinFilmThicknessMinimum = materialDefault('thinFilmThicknessMinimum');
    /** Linear channel sampled by thinFilmMap. Default `r`. */
    thinFilmMapChannel = materialDefault('thinFilmMapChannel');
    // Emission and geometry
    /** Emission color. Default `[1, 1, 1]`. */
    emissionColor = materialDefault('emissionColor');
    /** Emitted radiance scale; `0` disables emission. Default `0`. */
    emissionLuminance = materialDefault('emissionLuminance');
    /**
     * Coverage, `1` opaque. See `alphaMode`. Default `1`.
     * @deprecated Use geometryOpacity.
     */
    opacity = materialDefault('opacity');
    /**
     * Treat the surface as an infinitely thin shell (leaves, paper). Default `false`.
     * @deprecated Use geometryThinWalled.
     */
    thinWalled = materialDefault('thinWalled');
    /** Disables geometric back-face culling and permits back-face emission. Default `false`. */
    doubleSided = materialDefault('doubleSided');
    // Textures
    /** Base color texture, multiplied with `baseColor` using Texture color encoding. Default `undefined`. */
    map;
    /** Standalone opacity texture sampled from its green channel, matching Three.js. Default `undefined`. */
    alphaMap;
    /**
     * Coverage for surface and shadow rays: `opaque` ignores alpha inputs,
     * `mask` uses binary alpha testing, `blend` retains fractional coverage.
     * `auto` derives the mode from the alpha inputs. Default `auto`.
     */
    alphaMode = materialDefault('alphaMode');
    /** Alpha-test threshold for `mask` mode; equality is fully covered. Default `0`. */
    alphaCutoff = materialDefault('alphaCutoff');
    /** Emission texture multiplied with `emissionColor`. Default `undefined`. */
    emissiveMap;
    /** Tangent-space normal map. Default `undefined`. */
    normalMap;
    /** Normal map strength per axis. Default `[1, 1]`. */
    normalScale = materialDefault('normalScale');
    /** glTF-compatible B=metalness, G=specular roughness texture. Default `undefined`. */
    metallicRoughnessMap;
    /** Standalone roughness texture sampled from its green channel. Default `undefined`. */
    roughnessMap;
    /** Standalone metalness texture sampled from its blue channel. Default `undefined`. */
    metalnessMap;
    /** Multiplies transmission weight using the texture's red channel. Default `undefined`. */
    transmissionMap;
    /** Linear thickness-range texture; R and zero minimum preserve multiplication semantics. Default `undefined`. */
    thinFilmMap;
    /** Multiplies coatWeight by the linear red channel. Default `undefined`. */
    coatWeightMap;
    /** Multiplies coatRoughness by the linear green channel. Default `undefined`. */
    coatRoughnessMap;
    /** Multiplies fuzzColor by RGB channels using Texture color encoding. Default `undefined`. */
    fuzzColorMap;
    /** Multiplies fuzzRoughness by the linear alpha channel. Default `undefined`. */
    fuzzRoughnessMap;
    /** Multiplies specularWeight by the linear alpha channel. Default `undefined`. */
    specularWeightMap;
    /** Multiplies specularColor by RGB channels using Texture color encoding. Default `undefined`. */
    specularColorMap;
    /** Source convention for base specular anisotropy. `gltf` converts textured roughness and strength before coat roughening; `openpbr` uses native parameters. Default `openpbr`. */
    specularAnisotropyModel = 'openpbr';
    /** Linear RG tangent direction and B strength multiplier for the base specular layer. Default `undefined`. */
    anisotropyMap;
    /** Independent tangent-space coat normal in linear RGB. Without a map, coat uses the surface normal before base normal mapping. Default `undefined`. */
    coatNormalMap;
    /** XY strength of coatNormalMap; independent of normalScale. Default `[1, 1]`. */
    coatNormalScale = materialDefault('coatNormalScale');
    /** Base direction rotation in radians, counter-clockwise in tangent/bitangent space after RG decoding. Default `0`. */
    specularAnisotropyRotation = 0;
    /** Coat direction rotation in radians relative to the geometry tangent. Default `0`. */
    coatAnisotropyRotation = 0;
    /** GGX roughness anisotropy in [0, 1]; native OpenPBR or source glTF strength according to specularAnisotropyModel. Requires tangents. Default `0`. */
    get specularRoughnessAnisotropy() { return this.specularAnisotropy; }
    set specularRoughnessAnisotropy(value) { this.specularAnisotropy = value; }
    /** OpenPBR coat GGX roughness anisotropy in [0, 1]. Default `0`. */
    get coatRoughnessAnisotropy() { return this.coatAnisotropy; }
    set coatRoughnessAnisotropy(value) { this.coatAnisotropy = value; }
    /** Subsurface scattering anisotropy in [-1, 1]. Default `0`. */
    get subsurfaceScatterAnisotropy() { return this.subsurfaceAnisotropy; }
    set subsurfaceScatterAnisotropy(value) { this.subsurfaceAnisotropy = value; }
    /** Surface coverage; alphaMode controls testing and blending. Default `1`. */
    get geometryOpacity() { return this.opacity; }
    set geometryOpacity(value) { this.opacity = value; }
    /** Treat the surface as an infinitely thin shell. Default `false`. */
    get geometryThinWalled() { return this.thinWalled; }
    set geometryThinWalled(value) { this.thinWalled = value; }
    // Renderer extensions
    /**
     * Invisible ground that only receives shadows, composited over the
     * background. Default `false`.
     */
    shadowCatcher = materialDefault('shadowCatcher');
    /** Displays emission without scattering or illuminating other surfaces. Default `false`. */
    unlit = materialDefault('unlit');
    /** Radius of rounded-edge shading (shader bevel) in scene units. `0` disables it. Default `0`. */
    bevelSize = materialDefault('bevelSize');
    /** How map alpha is used: ignored, opacity or transmission. Default `opaque`. */
    mapAlphaUsage = materialDefault('mapAlphaUsage');
    /** Procedural UV projection for textures without (good) UVs. Default `none`. */
    uvProjection = materialDefault('uvProjection');
    /** UV scale used with `uvProjection`. Default `[1, 1]`. */
    uvProjectionScale = materialDefault('uvProjectionScale');
    // Displacement
    /** Height texture (red channel) for displacement. Default `undefined`. */
    displacementMap;
    /** Procedural UV projection for the displacement map. Default `none`. */
    displacementUvProjection = materialDefault('displacementUvProjection');
    /** UV scale used with `displacementUvProjection`. Default `1`. */
    displacementUvProjectionScale = materialDefault('displacementUvProjectionScale');
    /** Height multiplier in mesh-local coordinate units. Default `0.1`. */
    displacementScale = materialDefault('displacementScale');
    /** Offset added after scaling the height map, along the normal in mesh-local units; requires a displacement map. Default `0`. */
    displacementBias = materialDefault('displacementBias');
    /** Ray-marching step in mesh-local units; 0 automatically uses abs(displacementScale) / 32. Default `0`. */
    displacementStepSize = materialDefault('displacementStepSize');
}
export { materialAlphaModeConstants } from '../renderer/materialConstants.js';
export function resolveMaterialAlphaMode(material) {
    if (material.alphaMode !== 'auto')
        return material.alphaMode;
    if (material.alphaCutoff > 0)
        return 'mask';
    if (material.opacity < 1 ||
        material.mapAlphaUsage === "alpha" ||
        material.alphaMap) {
        return 'blend';
    }
    return 'opaque';
}
export { materialKeys, materialTextureKeys, materialGeometryKeys, materialParamKeys, getMaterialHashKey, resetMaterialTextureId } from './openPbrSchema.js';
