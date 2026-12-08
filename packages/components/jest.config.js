/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  testEnvironment: "jsdom",
  coverageDirectory: ".github/coverage",
  coverageReporters: ["json-summary"],
  transform: {
    "^.+\\.tsx?$": [
      "ts-jest",
      {
        tsconfig: {
          jsx: "react-jsx",
          module: "commonjs",
          esModuleInterop: true,
          strict: true,
          skipLibCheck: true,
        },
      },
    ],
  },
  moduleNameMapper: {
    "^@pelicanplatform/web-client$": "<rootDir>/../web-client/src",
    "^@pelicanplatform/hooks$": "<rootDir>/../hooks/src",
  },
};
