// React Native & Expo winter fetch multipart transport support URI parts and `bytes()` parts; DOM typings omit this overload.
export {};
declare global {
  interface FormData {
    append(
      name: string,
      value: { uri: string; type: string; name: string; bytes?: () => Promise<Uint8Array> },
    ): void;
  }
}
