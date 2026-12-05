import type { ImageModelFile } from "./image-install.js";

/**
 * Free image models the installer can fetch into a ComfyUI checkpoints folder. Sizes and SHA-256 hashes are the values
 * Hugging Face publishes for each file, so a download that does not match is rejected. Each entry is one checkpoint
 * file, which the ComfyUI adapter already loads (it builds a CheckpointLoaderSimple graph). FLUX needs a different
 * graph, so it is not listed until the adapter can build one.
 */
export const FREE_IMAGE_MODELS: readonly ImageModelFile[] = [
  {
    id: "sd15",
    label: "Stable Diffusion 1.5",
    fileName: "v1-5-pruned-emaonly.safetensors",
    url: "https://huggingface.co/stable-diffusion-v1-5/stable-diffusion-v1-5/resolve/main/v1-5-pruned-emaonly.safetensors",
    bytes: 4265146304,
    sha256: "6ce0161689b3853acaa03779ec93eafe75a02f4ced659bee03f50797806fa2fa",
    license: "CreativeML OpenRAIL-M",
  },
  {
    id: "sdxl-turbo",
    label: "SDXL-Turbo (fp16)",
    fileName: "sd_xl_turbo_1.0_fp16.safetensors",
    url: "https://huggingface.co/stabilityai/sdxl-turbo/resolve/main/sd_xl_turbo_1.0_fp16.safetensors",
    bytes: 6938081905,
    sha256: "e869ac7d6942cb327d68d5ed83a40447aadf20e0c3358d98b2cc9e270db0da26",
    license:
      "Stability AI non-commercial research terms (licence field 'other'; check the model card)",
  },
  {
    id: "sd-turbo",
    label: "SD-Turbo",
    fileName: "sd_turbo.safetensors",
    url: "https://huggingface.co/stabilityai/sd-turbo/resolve/main/sd_turbo.safetensors",
    bytes: 5214561328,
    sha256: "3f067a1b943cf162f2b8f8588f6cf5824bd5b4c7d1d88d87164b9ca123616549",
    license: "not listed in the repo metadata; check the model card",
  },
];
