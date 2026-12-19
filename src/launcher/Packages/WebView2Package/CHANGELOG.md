# Change Log
All notable changes to "twinBASIC WebView2Package" will be documented in this file.

## [vendored by tblaunch, 18th October 2026, from v0.0.3.0 as shipped in BETA 1010]
- project id changed to {0861ADB7-0D42-4EDE-BC1E-2D4456673825}, so a project that references this copy never
  resolves to the install's compiler package; the class ids are unchanged, so forms need no edit
- added: SubscribeDevToolsProtocolEvent / UnsubscribeDevToolsProtocolEvent and the DevToolsProtocolEvent event
  (ICoreWebView2.GetDevToolsProtocolEventReceiver), raised at once, in order with DevToolsProtocolResponse
- added: CapturePreview and the CapturePreviewCompleted event (ICoreWebView2.CapturePreview into a memory stream)
- added: the WindowCloseRequested event (ICoreWebView2.add_WindowCloseRequested), deferred like the others
- added: the DevToolsProtocolResult event, raised after DevToolsProtocolResponse with the method's HRESULT
- added (19th December 2026): DeferCreation and CreateNow, so that a control on a form can start its browser later, or again
  after its browser process has ended

## [v0.0.3.0, 15th September 2022]
- improved: made changes to ensure nothing within the package is being exposed unnecessarily

## [v0.0.2.0, 20th May 2022]
- changed the default values of most of the WebView2 options 

## [v0.0.1.0, 10th May 2022]
- initial release
