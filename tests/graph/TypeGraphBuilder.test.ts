import { describe, expect, test } from 'bun:test';
import { TypeGraphBuilder } from '../../src/graph/TypeGraphBuilder.js';
import { Project } from 'ts-morph';
import path from 'path';

const FIXTURE_PATH = path.resolve(__dirname, '../fixtures/simple-mapper');

describe('TypeGraphBuilder', () => {
  const project = new Project({ tsConfigFilePath: path.join(FIXTURE_PATH, 'tsconfig.json') });

  test('extracts type graph from Source class', () => {
    const builder = new TypeGraphBuilder();
    const sourceClass = project.getSourceFileOrThrow('Source.ts').getClassOrThrow('Source');
    const graph = builder.build(sourceClass);

    expect(graph.has('Source')).toBe(true);
    expect(graph.has('Address')).toBe(true);

    const sourceNode = graph.get('Source')!;
    expect(sourceNode.fields.has('name')).toBe(true);
    expect(sourceNode.fields.has('age')).toBe(true);
    expect(sourceNode.fields.has('address')).toBe(true);

    const nameField = sourceNode.fields.get('name')!;
    expect(nameField.isLeaf).toBe(true);

    const addressField = sourceNode.fields.get('address')!;
    expect(addressField.isLeaf).toBe(false);
    expect(addressField.elementClassName).toBe('Address');
  });

  test('extracts flat type graph from Target class', () => {
    const builder = new TypeGraphBuilder();
    const targetClass = project.getSourceFileOrThrow('Target.ts').getClassOrThrow('Target');
    const graph = builder.build(targetClass);

    expect(graph.has('Target')).toBe(true);
    const targetNode = graph.get('Target')!;
    expect(targetNode.fields.get('fullName')!.isLeaf).toBe(true);
    expect(targetNode.fields.get('userAge')!.isLeaf).toBe(true);
    expect(targetNode.fields.get('city')!.isLeaf).toBe(true);
  });

  test('getAllClassNames returns all classes in graph', () => {
    const builder = new TypeGraphBuilder();
    const sourceClass = project.getSourceFileOrThrow('Source.ts').getClassOrThrow('Source');
    const graph = builder.build(sourceClass);

    const classNames = builder.getAllClassNames(graph);
    expect(classNames.has('Source')).toBe(true);
    expect(classNames.has('Address')).toBe(true);
  });
});
