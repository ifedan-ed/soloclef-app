// The native PDF view (ios/PdfView.swift, android/…/PdfView.kt).
import { requireNativeView } from "expo";
import type { ComponentType } from "react";

import type { PdfViewProps } from "./PdfView.types";

const NativePdfView: ComponentType<PdfViewProps> = requireNativeView("PdfView");

export function PdfView(props: PdfViewProps) {
  return <NativePdfView {...props} />;
}
