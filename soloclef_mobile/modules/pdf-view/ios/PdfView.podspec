# The app's own module (modules/pdf-view): a PDF shown natively with PDFKit,
# opened at a page with the cited passage marked. Linked by Expo's
# autolinking from modules/. Not run yet: the first native build is P1.
Pod::Spec.new do |s|
  s.name           = 'PdfView'
  s.version        = '1.0.0'
  s.summary        = 'A PDF opened at a page, with passages marked'
  s.description    = 'PDFKit view for the Soloclef app: page jump, highlight boxes, page text and the boxes of a range of it'
  s.license        = 'UNLICENSED'
  s.author         = 'Danvics'
  s.homepage       = 'https://notes.danvics.com'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'PDFKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES'
  }

  s.source_files = "**/*.{h,m,swift}"
end
