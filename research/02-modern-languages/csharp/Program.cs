using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.FindSymbols;
using Microsoft.CodeAnalysis.Text;
using System.Runtime.Loader;

Console.WriteLine($"Roslyn {typeof(Compilation).Assembly.GetName().Version}");
using var ws = new AdhocWorkspace();
var api = ProjectId.CreateNewId();
var app = ProjectId.CreateNewId();
var users = DocumentId.CreateNewId(api);
var client = DocumentId.CreateNewId(app);
var options = new CSharpCompilationOptions(OutputKind.DynamicallyLinkedLibrary,
    nullableContextOptions: NullableContextOptions.Enable);
var solution = ws.CurrentSolution;
foreach (var (id, name) in new[] { (api, "Api"), (app, "Client") })
    solution = solution.AddProject(id, name, name, LanguageNames.CSharp)
        .WithProjectCompilationOptions(id, options)
        .AddMetadataReference(id, MetadataReference.CreateFromFile(typeof(object).Assembly.Location));
solution = solution.AddProjectReference(app, new ProjectReference(api))
    .AddDocument(users, "Users.cs", "").AddDocument(client, "Client.cs", "");
foreach (var stage in new[] { "base", "apiOnly", "changed", "bad", "fixed" }) {
    Console.WriteLine($"=== {stage} ===");
    var result = stage == "base" ? "User" : "User?";
    var missing = stage == "base" ? "throw new System.Exception()" : "null";
    var direct = stage switch {
        "bad" => "Users.FindUser(id)?.Name ?? \"\"",
        "fixed" => "Users.FindUser(id)?.Name",
        _ => "Users.FindUser(id).Name"
    };
    var forward = stage is "bad" or "fixed" ? "User?" : "User";
    var body = stage is "bad" or "fixed" ?
        "var snapshot = Current; return snapshot != null ? snapshot.Name : null;" :
        "return Current != null ? Current.Name : null;";
    var boxType = stage == "apiOnly" ? "User" : result;
    if (stage is "base" or "apiOnly") body = "return Current.Name;";
    var changing = stage is "base" or "apiOnly" ? "" : $$"""
        public class Changing {
            int reads;
            public User? Current => ++reads == 1 ? new User("Ada") : null;
            public string? Read() { {{body}} }
        }
        """;
    solution = solution.WithDocumentText(users, SourceText.From($$"""
        public class User(string name) { public string Name => name; }
        public static class Users {
            public static {{result}} FindUser(int id) =>
                id switch { 1 => new User("Ada"), 2 => new User(""), _ => {{missing}} };
        }
        """)).WithDocumentText(client, SourceText.From($$"""
        public static class Client {
            public static string? Direct(int id) => {{direct}};
            public static string? Guarded(int id) {
                User? local = Users.FindUser(id);
                return local != null ? local.Name : null;
            }
            public static {{forward}} Forward(int id) => Users.FindUser(id);
            public static string Unrelated() => Other.FindUser(0);
        }
        public static class Other { public static string FindUser(int id) => "other"; }
        public class Box({{boxType}} value) {
            public {{boxType}} Current { get; set; } = value;
            public string? Read() { {{body}} }
        }
        {{changing}}
        """));
    var lib = (await solution.GetProject(api)!.GetCompilationAsync())!;
    var program = (await solution.GetProject(app)!.GetCompilationAsync())!;
    var target = lib.GetTypeByMetadataName("Users")!.GetMembers("FindUser").Single();
    var refs = await SymbolFinder.FindReferencesAsync(target, solution);
    var hits = refs.SelectMany(r => r.Locations).Select(r => Line(r.Location)).Order().ToArray();
    Console.WriteLine("references=" + string.Join(",", hits));
    if (!hits.SequenceEqual(new[] {2,4,7})) throw new Exception("reference mismatch");
    var tree = program.SyntaxTrees.Single();
    var model = program.GetSemanticModel(tree);
    foreach (var n in tree.GetRoot().DescendantNodes()) {
        if (n is InvocationExpressionSyntax call) {
            var method = (IMethodSymbol)model.GetSymbolInfo(call).Symbol!;
            Console.WriteLine($"call L{Line(n.GetLocation())} {method} declared={method.ReturnNullableAnnotation} flow={model.GetTypeInfo(n).Nullability.FlowState}");
        }
        if (n is IdentifierNameSyntax ident && ident.Identifier.Text is "local" or "Current" or "snapshot")
            Console.WriteLine($"flow L{Line(n.GetLocation())} {ident} {model.GetTypeInfo(ident).Nullability.FlowState}");
    }
    var diags = lib.GetDiagnostics().Concat(program.GetDiagnostics()).Where(d => d.Severity >= DiagnosticSeverity.Warning).ToArray();
    foreach (var d in diags) Console.WriteLine($"{d.Severity} L{Line(d.Location)} {d.Id}");
    if (!diags.Select(d=>d.Id).Order().SequenceEqual(stage is "changed" or "apiOnly" ? new[]{"CS8602","CS8603"} : Array.Empty<string>()))
        throw new Exception("unexpected diagnostics");
    var context = new AssemblyLoadContext(stage, isCollectible:true);
    var loaded = new List<System.Reflection.Assembly>();
    foreach (var compilation in new[]{lib,program}) {
        using var stream = new MemoryStream();
        if (!compilation.Emit(stream).Success) throw new Exception("emit failed");
        stream.Position = 0;
        loaded.Add(context.LoadFromStream(stream));
    }
    var type = loaded[1].GetType("Client")!;
    var box = loaded[1].GetType("Box")!;
    var failures = new List<string>();
    foreach (var (id, expected) in new (int,string?)[]{(1,"Ada"),(2,""),(0,null)}) {
        if (stage == "base" && id==0) continue;
        foreach (var key in new[]{"Direct","Guarded","Forward","Box"}) {
            if (stage == "apiOnly" && key == "Box" && id == 0) continue;
            try {
                object? value;
                if (key=="Box") {
                    var u = loaded[0].GetType("Users")!.GetMethod("FindUser")!.Invoke(null,[id]);
                    value = box.GetMethod("Read")!.Invoke(Activator.CreateInstance(box,[u]),null);
                } else value = type.GetMethod(key)!.Invoke(null,[id]);
                if (key=="Forward") value=value?.GetType().GetProperty("Name")!.GetValue(value);
                if ((string?)value != expected) failures.Add($"{key}:{id}");
            } catch (System.Reflection.TargetInvocationException e) when (e.InnerException is NullReferenceException) {
                failures.Add($"{key}:{id}:NRE");
            }
        }
    }
    var other = (string)type.GetMethod("Unrelated")!.Invoke(null,null)!;
    Console.WriteLine($"contract failures=[{string.Join(",",failures)}] unrelated={other}");
    var expectedFailures = stage switch { "changed" or "apiOnly"=>"Direct:0:NRE", "bad"=>"Direct:0", _=>"" };
    if (string.Join(",",failures)!=expectedFailures || other!="other") throw new Exception("contract mismatch");
    if (stage is not ("base" or "apiOnly")) {
        var getter = loaded[1].GetType("Changing")!;
        string? observed;
        try { observed = (string?)getter.GetMethod("Read")!.Invoke(Activator.CreateInstance(getter),null); }
        catch (System.Reflection.TargetInvocationException e) when (e.InnerException is NullReferenceException) { observed = "NRE"; }
        Console.WriteLine($"changing={observed}");
        if (observed != (stage is "changed" or "apiOnly" ? "NRE" : "Ada")) throw new Exception("unexpected getter result");
    }
    context.Unload();
}
static int Line(Location l) => l.GetLineSpan().StartLinePosition.Line+1;
