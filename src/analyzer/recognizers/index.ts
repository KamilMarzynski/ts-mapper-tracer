import { DirectAssignmentRecognizer } from './DirectAssignment.js';
import { OptionalChainingRecognizer } from './OptionalChaining.js';
import { EnumMappingRecognizer } from './EnumMapping.js';
import { StringLiteralPropertyAccessRecognizer } from './StringLiteralPropertyAccess.js';
import { HelperMethodRecognizer } from './HelperMethod.js';
import { ComputedValueRecognizer } from './ComputedValue.js';
import { ConditionalMappingRecognizer } from './ConditionalMapping.js';
import { CollectionWrapperRecognizer } from './CollectionWrapper.js';
import { CollectionIterationRecognizer } from './CollectionIteration.js';
import { SubMapperCallRecognizer } from './SubMapperCall.js';
import { ObjectLiteralRecognizer } from './ObjectLiteral.js';
import { UnresolvedRecognizer } from './Unresolved.js';
import type { Recognizer } from '../../types/index.js';

/**
 * Returns built-in recognizers in priority order.
 * Order matters: more specific recognizers run first, Unresolved is always last.
 */
export function getBuiltinRecognizers(): Recognizer[] {
  return [
    // Specific patterns first (most precise matches)
    new DirectAssignmentRecognizer(),
    new OptionalChainingRecognizer(),
    new EnumMappingRecognizer(),
    new StringLiteralPropertyAccessRecognizer(),
    // Structural patterns
    new ObjectLiteralRecognizer(),
    new ConditionalMappingRecognizer(),
    new CollectionWrapperRecognizer(),
    new CollectionIterationRecognizer(),
    // Delegation patterns
    new SubMapperCallRecognizer(),
    new HelperMethodRecognizer(),
    // Broad patterns
    new ComputedValueRecognizer(),
    // Catch-all (always last)
    new UnresolvedRecognizer(),
  ];
}

export * from './DirectAssignment.js';
export * from './OptionalChaining.js';
export * from './EnumMapping.js';
export * from './StringLiteralPropertyAccess.js';
export * from './HelperMethod.js';
export * from './ComputedValue.js';
export * from './ConditionalMapping.js';
export * from './CollectionWrapper.js';
export * from './CollectionIteration.js';
export * from './SubMapperCall.js';
export * from './ObjectLiteral.js';
export * from './Unresolved.js';
