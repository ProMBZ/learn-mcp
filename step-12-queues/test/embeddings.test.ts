import {describe,expect,it} from "vitest";
import {deterministicEmbedding,EMBEDDING_DIMENSIONS,vectorLiteral} from "../src/embeddings";
describe("deterministic embedding test adapter",()=>{
 it("always produces a 1024-dimensional finite vector",()=>{
  const vector=deterministicEmbedding("brake parts return policy");
  expect(vector).toHaveLength(EMBEDDING_DIMENSIONS);
  expect(vector.every(Number.isFinite)).toBe(true);
 });
 it("is repeatable for an identical input",()=>{
  expect(deterministicEmbedding("supplier purchase approval")).toEqual(deterministicEmbedding("supplier purchase approval"));
 });
 it("validates vector dimensions before building a pgvector literal",()=>{
  expect(()=>vectorLiteral([0.1,0.2])).toThrow();
  expect(vectorLiteral(deterministicEmbedding("ok"))).toMatch(/^\[[\d.,-]+\]$/);
 });
});

