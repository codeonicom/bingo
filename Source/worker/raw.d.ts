// The tests read the app's page as text.
declare module '*?raw' {
  const text: string;
  export default text;
}
