// Source Ref: [architecture.md#L35-L65](file:///architecture.md)

/**
 * Generates a personalized greeting message.
 * @param name - The name of the person to greet.
 * @returns A greeting message.
 * @throws {TypeError} If name is not a string.
 */
export function greet(name: string): string {
  if (typeof name !== 'string') {
    throw new TypeError('Name must be a string');
  }
  
  if (name === '') {
    return 'Hello, stranger!';
  }
  
  return `Hello, ${name}!`;
}
