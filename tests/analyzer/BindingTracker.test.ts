import { describe, expect, test } from 'bun:test';
import { BindingTrackerImpl } from '../../src/analyzer/BindingTracker.js';

describe('BindingTrackerImpl', () => {
  test('resolves simple binding', () => {
    const tracker = new BindingTrackerImpl();
    tracker.addBinding('b', 'source.building');

    expect(tracker.resolve('b')).toBe('source.building');
    expect(tracker.resolve('unknown')).toBeNull();
  });

  test('resolves destructuring bindings', () => {
    const tracker = new BindingTrackerImpl();
    tracker.addDestructuring(
      { city: 'city', zip: 'postalCode' },
      'source.address'
    );

    expect(tracker.resolve('city')).toBe('source.address.city');
    expect(tracker.resolve('zip')).toBe('source.address.postalCode');
  });

  test('resolves property access chains', () => {
    const tracker = new BindingTrackerImpl();
    tracker.addBinding('b', 'source.building');

    expect(tracker.resolvePropertyAccess('b.type')).toBe('source.building.type');
    expect(tracker.resolvePropertyAccess('b.address.city')).toBe('source.building.address.city');
  });

  test('resolves longest prefix match', () => {
    const tracker = new BindingTrackerImpl();
    tracker.addBinding('source', 'Project');
    tracker.addBinding('source.building', 'Building');

    expect(tracker.resolvePropertyAccess('source.building.type')).toBe('Building.type');
  });

  test('returns original expression when no binding found', () => {
    const tracker = new BindingTrackerImpl();
    expect(tracker.resolvePropertyAccess('unknown.field')).toBe('unknown.field');
  });

  test('clone creates independent copy', () => {
    const original = new BindingTrackerImpl();
    original.addBinding('a', 'source.x');

    const cloned = original.clone();
    cloned.addBinding('b', 'source.y');

    expect(original.resolve('b')).toBeNull();
    expect(cloned.resolve('a')).toBe('source.x');
    expect(cloned.resolve('b')).toBe('source.y');
  });
});
