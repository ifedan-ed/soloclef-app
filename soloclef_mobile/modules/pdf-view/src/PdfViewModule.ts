// The native module's two reads (ios/PdfViewModule.swift, android/…/PdfText.kt).
import { requireNativeModule } from "expo";

import type { PdfViewModuleType } from "./PdfView.types";

export default requireNativeModule<PdfViewModuleType>("PdfView");
