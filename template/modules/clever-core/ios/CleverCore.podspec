Pod::Spec.new do |s|
  s.name           = 'CleverCore'
  s.version        = '0.0.1'
  s.summary        = 'Proven CleverLang logic for React Native'
  s.homepage       = 'https://cleverlang.org'
  s.license        = 'MIT'
  s.author         = 'CleverNative'
  s.source         = { :path => '.' }
  s.platforms      = { :ios => '16.4' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files   = '*.{h,c,swift}'
  s.public_header_files = 'app.h'
end
