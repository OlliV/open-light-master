import { wgslTurbopackRule } from '@vgpu/wgsl/next';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
	turbopack: {
		// The EVA-UI WebGPU post-processing layer imports its shaders as modules.
		rules: { '*.wgsl': wgslTurbopackRule({ minify: true }) },
	},
};

export default nextConfig;
