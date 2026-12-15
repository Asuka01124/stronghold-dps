export function edgeFunctionConfig(route, origin, outDir) {
  const dir = 'edge-functions/' + route
  return {
    configFile: false,
    publicDir: false,
    define: { 'import.meta.env.EDGEONE_SHARE_ORIGIN': JSON.stringify(origin) },
    build: {
      outDir: outDir + '/' + dir,
      target: 'es2020',
      // EdgeOne 按函数名识别入口，压缩会把 onRequest 改成单字母，导致路由返回 404。
      minify: false,
      lib: { entry: dir + '/[[default]].js', formats: ['es'], fileName: () => '[[default]].js' },
    },
  }
}
