import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import react from "@vitejs/plugin-react";
import {defineConfig} from "vite";
import {viteSingleFile} from "vite-plugin-singlefile";
const root=fileURLToPath(new URL(".",import.meta.url));
const input=process.env.INPUT;
if(!input)throw new Error("INPUT must name a widget HTML entry file.");
export default defineConfig({root,plugins:[react(),viteSingleFile()],build:{outDir:"dist",emptyOutDir:false,cssCodeSplit:false,sourcemap:false,rollupOptions:{input:resolve(root,input)}}});
