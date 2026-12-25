import ExpoModulesCore

// Holds the app's state and calls the C generated from app.clvr. Every call returns the new screen.
public class CleverCoreModule: Module {
  private var state: OpaquePointer?

  public func definition() -> ModuleDefinition {
    Name("CleverCore")

    Function("start") { () -> String in
      self.replaceState(with: cleverStart())
      return self.screen()
    }

    Function("dispatch") { (message: [UInt8], text: String) -> String in
      guard let state = self.state else { return self.screen() }
      let typed = Array(text.utf8)
      self.replaceState(with: cleverDispatch(
        clv_bytes_data(state), clv_bytes_len(state),
        message, UInt64(message.count),
        typed, UInt64(typed.count)))
      return self.screen()
    }

    OnDestroy { self.replaceState(with: nil) }
  }

  private func replaceState(with next: OpaquePointer?) {
    if let state { clv_drop(state) }
    state = next
  }

  private func screen() -> String {
    if state == nil { state = cleverStart() }
    let block = cleverRender(clv_bytes_data(state), clv_bytes_len(state))
    defer { clv_drop(block) }
    return String(decoding: UnsafeBufferPointer(start: clv_bytes_data(block), count: Int(clv_bytes_len(block))), as: UTF8.self)
  }
}
