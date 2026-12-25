package expo.modules.browsercdp

import android.net.LocalSocket
import android.net.LocalSocketAddress
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.webkit.CookieManager
import android.webkit.WebStorage
import android.webkit.WebView
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.CopyOnWriteArraySet
import kotlin.concurrent.thread

/**
 * Localhost Chrome DevTools Protocol (CDP) bridge and offline Eruda DevTools
 * asset loader for NEXORA AI's Android WebViews.
 *
 * Proxies HTTP (`/json/version`, `/json/list`, `/json/new`, etc.) and WebSocket
 * upgrade connections (`/devtools/page/<id>`, `/devtools/browser`) on
 * `127.0.0.1:<port>` to Android WebView's abstract DevTools socket
 * `webview_devtools_remote_<pid>`, allowing Playwright or Puppeteer in PRoot/Termux
 * to inspect and drive mobile tabs cleanly.
 */
class BrowserCdpModule : Module() {
  private val lock = Any()
  private val activeClientSockets = CopyOnWriteArraySet<Socket>()

  @Volatile
  private var serverSocket: ServerSocket? = null

  @Volatile
  private var acceptThread: Thread? = null

  @Volatile
  private var serverPort: Int? = null

  @Volatile
  private var cachedErudaSource: String? = null

  override fun definition() = ModuleDefinition {
    Name("BrowserCdp")

    OnDestroy {
      stopServerInternal()
    }

    AsyncFunction("setWebDebuggingEnabled") { enabled: Boolean ->
      setWebDebuggingOnMain(enabled)
      true
    }

    AsyncFunction("startServer") { requestedPort: Int? ->
      val port = (requestedPort ?: 9222).coerceIn(0, 65535)
      setWebDebuggingOnMain(true)
      startServerInternal(port)
      buildStatus()
    }

    AsyncFunction("stopServer") {
      stopServerInternal()
      true
    }

    AsyncFunction("getStatus") {
      buildStatus()
    }

    AsyncFunction("getErudaBundle") {
      loadErudaSource()
    }

    AsyncFunction("clearSiteData") {
      Handler(Looper.getMainLooper()).post {
        runCatching {
          val cm = CookieManager.getInstance()
          cm.removeAllCookies(null)
          cm.flush()
          WebStorage.getInstance().deleteAllData()
        }
      }
      true
    }
  }

  private fun setWebDebuggingOnMain(enabled: Boolean) {
    Handler(Looper.getMainLooper()).post {
      runCatching { WebView.setWebContentsDebuggingEnabled(enabled) }
    }
  }

  private fun loadErudaSource(): String {
    cachedErudaSource?.let { return it }
    val context = appContext.reactContext
      ?: throw IllegalStateException("React context unavailable.")
    val source = context.assets.open("eruda/eruda.js").use { stream ->
      stream.readBytes().toString(Charsets.UTF_8)
    }
    cachedErudaSource = source
    return source
  }

  private fun startServerInternal(requestedPort: Int) {
    synchronized(lock) {
      val existing = serverSocket
      if (existing != null && !existing.isClosed) {
        return
      }

      val loopback = InetAddress.getByName("127.0.0.1")
      val socket = try {
        ServerSocket(requestedPort, 16, loopback)
      } catch (_: Exception) {
        // Fall back to any ephemeral loopback port if 9222 is already taken.
        ServerSocket(0, 16, loopback)
      }
      serverSocket = socket
      serverPort = socket.localPort

      val worker = thread(name = "nexora-cdp-accept", isDaemon = true) {
        try {
          while (!socket.isClosed) {
            val client = socket.accept()
            activeClientSockets.add(client)
            thread(name = "nexora-cdp-client", isDaemon = true) {
              try {
                handleClient(client, socket.localPort)
              } catch (_: Exception) {
                // Connection closed or failed cleanly.
              } finally {
                activeClientSockets.remove(client)
                runCatching { client.close() }
              }
            }
          }
        } catch (_: Exception) {
          // Server socket closed.
        }
      }
      acceptThread = worker
    }
  }

  private fun stopServerInternal() {
    synchronized(lock) {
      val socket = serverSocket
      serverSocket = null
      serverPort = null
      runCatching { socket?.close() }
      acceptThread?.interrupt()
      acceptThread = null
      for (client in activeClientSockets.toList()) {
        runCatching { client.close() }
      }
      activeClientSockets.clear()
    }
  }

  private fun buildStatus(): Map<String, Any?> {
    val socket = serverSocket
    val port = serverPort
    val running = socket != null && !socket.isClosed && port != null
    val targetCount = if (running) {
      runCatching { fetchUpstreamTargets().length() }.getOrDefault(0)
    } else {
      0
    }
    return mapOf(
      "running" to running,
      "port" to (if (running) port else null),
      "httpUrl" to (if (running) "http://127.0.0.1:$port" else null),
      "wsUrl" to (if (running) "ws://127.0.0.1:$port/devtools/browser" else null),
      "targetCount" to targetCount,
    )
  }

  private fun webViewSocketName() = "webview_devtools_remote_${Process.myPid()}"

  private fun openWebViewSocket(): LocalSocket {
    return LocalSocket().apply {
      connect(LocalSocketAddress(webViewSocketName(), LocalSocketAddress.Namespace.ABSTRACT))
      soTimeout = 10_000
    }
  }

  private fun handleClient(client: Socket, port: Int) {
    client.soTimeout = 15_000
    val input = BufferedInputStream(client.getInputStream(), 16 * 1024)
    val output = client.getOutputStream()
    val head = readHttpHead(input) ?: return
    val lines = head.split("\r\n").filter { it.isNotEmpty() }
    if (lines.isEmpty()) return

    val requestParts = lines[0].split(" ")
    if (requestParts.size < 2) {
      writeHttpJson(output, 400, """{"error":"Bad request"}""")
      return
    }
    val method = requestParts[0].uppercase()
    val rawPath = requestParts[1]
    val pathOnly = rawPath.substringBefore('?')

    val headers = LinkedHashMap<String, String>()
    for (line in lines.drop(1)) {
      val idx = line.indexOf(':')
      if (idx > 0) {
        headers[line.substring(0, idx).trim().lowercase()] = line.substring(idx + 1).trim()
      }
    }

    if (headers["upgrade"]?.equals("websocket", ignoreCase = true) == true) {
      if (!pathOnly.startsWith("/devtools/")) {
        writeHttpJson(output, 404, """{"error":"Unknown DevTools WebSocket target"}""")
        return
      }
      proxyWebSocket(client, input, output, rawPath, lines.drop(1))
      return
    }

    when (pathOnly) {
      "/json/version" -> {
        val versionJson = buildVersionJson(port)
        writeHttpJson(output, 200, versionJson.toString())
      }
      "/json", "/json/list" -> {
        val targets = rewriteTargetsForPort(fetchUpstreamTargets(), port)
        writeHttpJson(output, 200, targets.toString())
      }
      else -> {
        if (pathOnly.startsWith("/json/")) {
          val (statusCode, body) = forwardUpstreamHttp(method, rawPath)
          writeHttpJson(output, statusCode, body)
        } else {
          writeHttpJson(output, 404, """{"error":"Not found"}""")
        }
      }
    }
  }

  private fun buildVersionJson(port: Int): JSONObject {
    val upstream = runCatching {
      val (_, body) = forwardUpstreamHttp("GET", "/json/version")
      JSONObject(body)
    }.getOrNull() ?: JSONObject()
    upstream.put("Browser", upstream.optString("Browser", "AndroidWebView/NEXORA"))
    upstream.put("Protocol-Version", upstream.optString("Protocol-Version", "1.3"))
    upstream.put("webSocketDebuggerUrl", "ws://127.0.0.1:$port/devtools/browser")
    return upstream
  }

  private fun fetchUpstreamTargets(): JSONArray {
    val (statusCode, body) = forwardUpstreamHttp("GET", "/json/list")
    if (statusCode !in 200..299 || body.isBlank()) return JSONArray()
    return runCatching { JSONArray(body) }.getOrDefault(JSONArray())
  }

  private fun rewriteTargetsForPort(targets: JSONArray, port: Int): JSONArray {
    val rewritten = JSONArray()
    for (i in 0 until targets.length()) {
      val obj = targets.optJSONObject(i) ?: continue
      val copy = JSONObject(obj.toString())
      val id = copy.optString("id")
      if (id.isNotEmpty()) {
        copy.put("webSocketDebuggerUrl", "ws://127.0.0.1:$port/devtools/page/$id")
        copy.put(
          "devtoolsFrontendUrl",
          "/devtools/inspector.html?ws=127.0.0.1:$port/devtools/page/$id",
        )
      }
      rewritten.put(copy)
    }
    return rewritten
  }

  private fun forwardUpstreamHttp(method: String, rawPath: String): Pair<Int, String> {
    val upstream = openWebViewSocket()
    return upstream.use { sock ->
      val req = "$method $rawPath HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n"
      sock.outputStream.write(req.toByteArray(Charsets.ISO_8859_1))
      sock.outputStream.flush()

      val sockIn = BufferedInputStream(sock.inputStream, 16 * 1024)
      val head = readHttpHead(sockIn) ?: return 502 to """{"error":"Empty upstream response"}"""
      val statusLine = head.lineSequence().firstOrNull().orEmpty()
      val code = statusLine.split(" ").getOrNull(1)?.toIntOrNull() ?: 502
      val body = readHttpBody(sockIn, head)
      code to body
    }
  }

  private fun proxyWebSocket(
    client: Socket,
    clientIn: BufferedInputStream,
    clientOut: OutputStream,
    rawPath: String,
    rawHeaderLines: List<String>,
  ) {
    val upstream = openWebViewSocket()
    try {
      val req = StringBuilder()
      req.append("GET ").append(rawPath).append(" HTTP/1.1\r\n")
      req.append("Host: localhost\r\n")
      for (line in rawHeaderLines) {
        val lower = line.lowercase()
        if (lower.startsWith("host:") || lower.startsWith("origin:")) continue
        req.append(line).append("\r\n")
      }
      req.append("\r\n")
      upstream.outputStream.write(req.toString().toByteArray(Charsets.ISO_8859_1))
      upstream.outputStream.flush()

      val upstreamIn = BufferedInputStream(upstream.inputStream, 32 * 1024)
      val upstreamHead = readHttpHead(upstreamIn)
      if (upstreamHead == null || !upstreamHead.startsWith("HTTP/1.1 101")) {
        writeHttpJson(clientOut, 502, """{"error":"WebView DevTools handshake rejected"}""")
        upstream.close()
        return
      }

      clientOut.write((upstreamHead + "\r\n").toByteArray(Charsets.ISO_8859_1))
      clientOut.flush()

      client.soTimeout = 0
      upstream.soTimeout = 0

      val t1 = thread(name = "cdp-pipe-up", isDaemon = true) {
        pipeStreams(clientIn, upstream.outputStream)
        runCatching { upstream.shutdownOutput() }
      }
      pipeStreams(upstreamIn, clientOut)
      runCatching { client.shutdownOutput() }
      t1.join(500)
    } finally {
      runCatching { upstream.close() }
      runCatching { client.close() }
    }
  }

  private fun pipeStreams(source: InputStream, sink: OutputStream) {
    val buf = ByteArray(16 * 1024)
    try {
      while (true) {
        val read = source.read(buf)
        if (read < 0) break
        sink.write(buf, 0, read)
        sink.flush()
      }
    } catch (_: Exception) {
      // Stream terminated cleanly.
    }
  }

  private fun readHttpHead(input: InputStream): String? {
    val out = ByteArrayOutputStream()
    var matched = 0
    while (true) {
      val b = input.read()
      if (b < 0) return if (out.size() == 0) null else out.toString("ISO-8859-1")
      out.write(b)
      matched = when {
        (matched == 0 || matched == 2) && b == '\r'.code -> matched + 1
        (matched == 1 || matched == 3) && b == '\n'.code -> matched + 1
        b == '\r'.code -> 1
        else -> 0
      }
      if (matched == 4) {
        return out.toString("ISO-8859-1").removeSuffix("\r\n")
      }
      if (out.size() > 64 * 1024) {
        throw IllegalStateException("HTTP header exceeded limit")
      }
    }
  }

  private fun readHttpBody(input: BufferedInputStream, head: String): String {
    val headers = head.lineSequence().drop(1).mapNotNull { line ->
      val idx = line.indexOf(':')
      if (idx > 0) line.substring(0, idx).trim().lowercase() to line.substring(idx + 1).trim()
      else null
    }.toMap()

    val contentLength = headers["content-length"]?.toIntOrNull()
    if (contentLength != null && contentLength >= 0) {
      val bytes = ByteArray(contentLength)
      var offset = 0
      while (offset < contentLength) {
        val n = input.read(bytes, offset, contentLength - offset)
        if (n < 0) break
        offset += n
      }
      return String(bytes, 0, offset, Charsets.UTF_8)
    }

    if (headers["transfer-encoding"]?.contains("chunked", ignoreCase = true) == true) {
      val out = ByteArrayOutputStream()
      while (true) {
        val sizeLine = StringBuilder()
        while (true) {
          val b = input.read()
          if (b < 0 || b == '\n'.code) break
          if (b != '\r'.code) sizeLine.append(b.toChar())
        }
        val size = sizeLine.toString().substringBefore(';').trim().toIntOrNull(16) ?: break
        if (size == 0) break
        val chunk = ByteArray(size)
        var offset = 0
        while (offset < size) {
          val n = input.read(chunk, offset, size - offset)
          if (n < 0) break
          offset += n
        }
        out.write(chunk, 0, offset)
        input.read()
        input.read()
      }
      return out.toString("UTF-8")
    }

    val out = ByteArrayOutputStream()
    val buf = ByteArray(8192)
    while (true) {
      val n = input.read(buf)
      if (n < 0) break
      out.write(buf, 0, n)
    }
    return out.toString("UTF-8")
  }

  private fun writeHttpJson(output: OutputStream, statusCode: Int, jsonBody: String) {
    val bytes = jsonBody.toByteArray(Charsets.UTF_8)
    val reason = when (statusCode) {
      200 -> "OK"
      400 -> "Bad Request"
      404 -> "Not Found"
      502 -> "Bad Gateway"
      else -> "OK"
    }
    val header =
      "HTTP/1.1 $statusCode $reason\r\n" +
        "Content-Type: application/json; charset=utf-8\r\n" +
        "Content-Length: ${bytes.size}\r\n" +
        "Connection: close\r\n\r\n"
    output.write(header.toByteArray(Charsets.ISO_8859_1))
    output.write(bytes)
    output.flush()
  }
}
