on run
  set projectDir to "/Users/liugancheng/Documents/玄枢/ziwei-doushu"
  set npmBin to "/usr/local/bin/npm"
  set runtimePath to "/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
  set shellPrefix to "cd " & quoted form of projectDir & " && PATH=" & quoted form of runtimePath & " " & quoted form of npmBin

  try
    set statusText to do shell script shellPrefix & " run lan:status"
  on error errText
    display dialog "无法检查玄枢服务：" & return & errText buttons {"知道了"} default button "知道了"
    return
  end try

  if statusText contains "is running" then
    set actionButton to button returned of (display dialog "玄枢服务正在运行。请选择要做的事。" buttons {"关闭服务", "复制手机地址", "打开页面"} default button "打开页面")

    if actionButton is "关闭服务" then
      do shell script shellPrefix & " run lan:stop"
      display notification "玄枢服务已关闭" with title "玄枢开关"
      return
    end if

    if actionButton is "复制手机地址" then
      set mobileUrl to do shell script shellPrefix & " run --silent lan:share"
      set the clipboard to mobileUrl
      display dialog "手机访问地址已复制。" & return & return & "把地址发到同一 Wi-Fi 下的手机并打开一次，之后手机即可使用 GPT 解读。" buttons {"知道了"} default button "知道了"
      return
    end if

    set localUrl to do shell script shellPrefix & " run --silent lan:url"
    open location localUrl
    return
  end if

  do shell script shellPrefix & " run lan:start"
  set localUrl to do shell script shellPrefix & " run --silent lan:url"
  open location localUrl
  display notification "玄枢服务已启动；再次点开关可复制手机地址" with title "玄枢开关"
end run
