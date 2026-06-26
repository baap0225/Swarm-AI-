// Source Ref: [architecture.md#L35-L65](file:///architecture.md)

import { greet } from './index';

describe('greet function', () => {
  test('Standard Greeting - Alice', () => {
    expect(greet('Alice')).toBe('Hello, Alice!');
  });

  test('Standard Greeting - Bob', () => {
    expect(greet('Bob')).toBe('Hello, Bob!');
  });

  test('Empty String', () => {
    expect(greet('')).toBe('Hello, stranger!');
  });

  test('Null Input', () => {
    // @ts-expect-error Testing invalid runtime input type
    expect(() => greet(null)).toThrow(TypeError);
  });

  test('Integer Input', () => {
    // @ts-expect-error Testing invalid runtime input type
    expect(() => greet(123)).toThrow(TypeError);
  });
});
