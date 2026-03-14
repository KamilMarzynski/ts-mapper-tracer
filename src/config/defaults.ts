import type { TraceMappingConfig } from '../types/index.js';

export type ResolvedConfig = Required<Omit<TraceMappingConfig, 'customRecognizers'>> & {
  customRecognizers: TraceMappingConfig['customRecognizers'];
  fromName: string;
  fromFile?: string;
  toName: string;
  toFile?: string;
};

export function resolveConfig(config: TraceMappingConfig): ResolvedConfig {
  const from = typeof config.from === 'string' ? { name: config.from } : config.from;
  const to = typeof config.to === 'string' ? { name: config.to } : config.to;

  return {
    tsconfig: config.tsconfig,
    from: config.from,
    to: config.to,
    fromName: from.name,
    fromFile: from.file,
    toName: to.name,
    toFile: to.file,
    discovery: config.discovery ?? 'crawl',
    maxDepth: config.maxDepth ?? Infinity,
    confidenceThreshold: config.confidenceThreshold ?? 'all',
    customRecognizers: config.customRecognizers,
    output: config.output ?? ['graph'],
  };
}
