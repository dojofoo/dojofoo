module.exports = {
  hooks: {
    beforePacking(pkg) {
      // Roam installs the unpacked plugin as a project. npm resolves even omitted dev dependencies.
      if (pkg.name === "@dojofoo/roam-plugin") {
        const sdk = "@earendil-works/pi-roam";
        pkg.devDependencies = { [sdk]: pkg.devDependencies[sdk] };
      }
      return pkg;
    },
  },
};
