// Leaves a folder (and so everything in it) out of iCloud and computer
// backups: NSURLIsExcludedFromBackupKey, which expo-file-system cannot set.
// The file cache and Keep offline items live in such folders (plan §5; P3).
// Carried from PedsHub Tools; not run yet (no native build in P0).
import ExpoModulesCore

public class NoBackupModule: Module {
  public func definition() -> ModuleDefinition {
    Name("NoBackup")

    // True once the folder at this file:// address is excluded.
    Function("exclude") { (uri: String) -> Bool in
      guard var url = URL(string: uri), url.isFileURL else { return false }
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      do {
        try url.setResourceValues(values)
        return true
      } catch {
        return false
      }
    }
  }
}
